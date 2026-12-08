package com.sanye.sanye_anime;

import android.content.Context;
import android.opengl.GLES20;
import androidx.media3.common.VideoFrameProcessingException;
import androidx.media3.common.util.GlProgram;
import androidx.media3.common.util.GlUtil;
import androidx.media3.common.util.Size;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.effect.BaseGlShaderProgram;
import androidx.media3.effect.GlEffect;
import androidx.media3.effect.GlShaderProgram;
import java.io.IOException;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.function.Consumer;

/**
 * Media3 原生 Anime4K Restore CNN S。
 *
 * <p>四遍卷积来自项目已依赖的 MIT anime4k.js 1.1.3，不使用 Animeko 的 AGPL 实现。中间纹理
 * 使用半精度浮点并复用，避免每帧重新分配；最终帧写回 Media3 自己的输出纹理。
 */
@UnstableApi
final class Media3Anime4KEffect implements GlEffect {
    private static final String DIRECTORY = "shaders/anime4k/";
    private static final String VERTEX = "common.vert";
    private static final String[] FRAGMENTS = {
            "restore-s-0.frag",
            "restore-s-1.frag",
            "restore-s-2.frag",
            "restore-s-3.frag",
    };
    private final Consumer<String> backendReporter;

    Media3Anime4KEffect(Consumer<String> backendReporter) {
        this.backendReporter = backendReporter;
    }

    @Override
    public GlShaderProgram toGlShaderProgram(Context context, boolean useHdr)
            throws VideoFrameProcessingException {
        String renderer = GLES20.glGetString(GLES20.GL_RENDERER);
        if (!Media3Anime4KPolicy.supportsNetwork(renderer)) {
            backendReporter.accept("anime4k-lite");
            return new Media3SharpenEffect(Media3SharpenEffect.QUALITY_AMOUNT)
                    .toGlShaderProgram(context, useHdr);
        }
        try {
            String vertex = asset(context, VERTEX);
            String[] fragments = new String[FRAGMENTS.length];
            for (int index = 0; index < FRAGMENTS.length; index++) {
                fragments[index] = asset(context, FRAGMENTS[index]);
            }
            Anime4KProgram program = new Anime4KProgram(vertex, fragments);
            backendReporter.accept("anime4k-cnn");
            return program;
        } catch (IOException | VideoFrameProcessingException failure) {
            // 单个设备的 GLSL 编译器拒绝四遍网络时，退回已知可运行的轻量锐化，不让播放失败。
            backendReporter.accept("anime4k-fallback");
            return new Media3SharpenEffect(Media3SharpenEffect.QUALITY_AMOUNT)
                    .toGlShaderProgram(context, useHdr);
        }
    }

    private static String asset(Context context, String name) throws IOException {
        try (InputStream input = context.getAssets().open(DIRECTORY + name)) {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            for (int read; (read = input.read(buffer)) != -1; ) output.write(buffer, 0, read);
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static final class Anime4KProgram extends BaseGlShaderProgram {
        private final GlProgram[] programs;
        private int width;
        private int height;
        private int texture0;
        private int texture1;
        private int texture2;
        private int fbo0;
        private int fbo1;
        private int fbo2;

        Anime4KProgram(String vertex, String[] fragments) throws VideoFrameProcessingException {
            super(true, 1);
            programs = new GlProgram[fragments.length];
            try {
                for (int index = 0; index < fragments.length; index++) {
                    GlProgram program = new GlProgram(vertex, fragments[index]);
                    program.setBufferAttribute("aFramePosition",
                            GlUtil.getNormalizedCoordinateBounds(), GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE);
                    programs[index] = program;
                }
            } catch (GlUtil.GlException failure) {
                throw new VideoFrameProcessingException("无法编译原生 Anime4K 着色器", failure);
            }
        }

        @Override
        public Size configure(int inputWidth, int inputHeight) throws VideoFrameProcessingException {
            if (inputWidth <= 0 || inputHeight <= 0) throw new VideoFrameProcessingException("视频尺寸无效");
            if (width != inputWidth || height != inputHeight || texture0 == 0) {
                try {
                    releaseIntermediate();
                    width = inputWidth;
                    height = inputHeight;
                    texture0 = GlUtil.createTexture(width, height, true);
                    texture1 = GlUtil.createTexture(width, height, true);
                    texture2 = GlUtil.createTexture(width, height, true);
                    GlUtil.bindTexture(GLES20.GL_TEXTURE_2D, texture0, GLES20.GL_NEAREST);
                    GlUtil.bindTexture(GLES20.GL_TEXTURE_2D, texture1, GLES20.GL_NEAREST);
                    GlUtil.bindTexture(GLES20.GL_TEXTURE_2D, texture2, GLES20.GL_NEAREST);
                    fbo0 = GlUtil.createFboForTexture(texture0);
                    fbo1 = GlUtil.createFboForTexture(texture1);
                    fbo2 = GlUtil.createFboForTexture(texture2);
                } catch (GlUtil.GlException failure) {
                    throw new VideoFrameProcessingException("无法分配原生 Anime4K 纹理", failure);
                }
            }
            return new Size(width, height);
        }

        @Override
        public void drawFrame(int inputTexId, long presentationTimeUs)
                throws VideoFrameProcessingException {
            try {
                int[] originalFramebuffer = new int[1];
                GLES20.glGetIntegerv(GLES20.GL_FRAMEBUFFER_BINDING, originalFramebuffer, 0);
                float[] textureSize = {width, height};
                drawSingle(programs[0], fbo0, inputTexId, "MAIN", textureSize);
                drawSingle(programs[1], fbo1, texture0, "conv2d_tf", textureSize);
                drawSingle(programs[2], fbo2, texture1, "conv2d_1_tf", textureSize);
                GlUtil.focusFramebufferUsingCurrentContext(originalFramebuffer[0], width, height);
                drawDual(programs[3], inputTexId, texture2, textureSize);
            } catch (GlUtil.GlException failure) {
                throw new VideoFrameProcessingException(failure, presentationTimeUs);
            }
        }

        private void drawSingle(GlProgram program, int framebuffer, int inputTexture, String sampler,
                float[] textureSize)
                throws GlUtil.GlException {
            GlUtil.focusFramebufferUsingCurrentContext(framebuffer, width, height);
            bindCommon(program, textureSize);
            program.setSamplerTexIdUniform(sampler, inputTexture, 0);
            draw(program);
        }

        private void drawDual(GlProgram program, int originalTexture, int featureTexture,
                float[] textureSize) throws GlUtil.GlException {
            bindCommon(program, textureSize);
            program.setSamplerTexIdUniform("MAIN", originalTexture, 0);
            program.setSamplerTexIdUniform("conv2d_2_tf", featureTexture, 1);
            draw(program);
        }

        private void bindCommon(GlProgram program, float[] textureSize) throws GlUtil.GlException {
            program.use();
            program.setFloatsUniformIfPresent("u_resolution", new float[]{width, height});
            program.setFloatsUniform("u_texture_size", textureSize);
        }

        private void draw(GlProgram program) throws GlUtil.GlException {
            program.bindAttributesAndUniforms();
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
            GlUtil.checkGlError();
        }

        @Override
        public void release() throws VideoFrameProcessingException {
            try {
                releaseIntermediate();
                for (GlProgram program : programs) program.delete();
            } catch (GlUtil.GlException failure) {
                throw new VideoFrameProcessingException("无法释放原生 Anime4K 资源", failure);
            }
            super.release();
        }

        private void releaseIntermediate() throws GlUtil.GlException {
            if (fbo0 != 0) GlUtil.deleteFbo(fbo0);
            if (fbo1 != 0) GlUtil.deleteFbo(fbo1);
            if (fbo2 != 0) GlUtil.deleteFbo(fbo2);
            if (texture0 != 0) GlUtil.deleteTexture(texture0);
            if (texture1 != 0) GlUtil.deleteTexture(texture1);
            if (texture2 != 0) GlUtil.deleteTexture(texture2);
            fbo0 = fbo1 = fbo2 = 0;
            texture0 = texture1 = texture2 = 0;
        }
    }
}
