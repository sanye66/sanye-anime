package com.sanye.sanye_anime;

import android.content.Context;
import android.opengl.GLES20;
import androidx.media3.common.Effect;
import androidx.media3.common.VideoFrameProcessingException;
import androidx.media3.common.util.GlProgram;
import androidx.media3.common.util.GlUtil;
import androidx.media3.common.util.Size;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.effect.BaseGlShaderProgram;
import androidx.media3.effect.Contrast;
import androidx.media3.effect.GlEffect;
import androidx.media3.effect.GlShaderProgram;
import java.util.Collections;
import java.util.List;
import java.util.function.Consumer;

/**
 * Media3 原生轻量锐化。
 *
 * <p>与 Animeko 的接入位置相同：作为 {@link GlEffect} 接进 ExoPlayer effect graph，硬解后的
 * 视频帧仍由 Media3 合成。着色器只做 5 次采样，性能和画质档只改变锐化强度，不把低帧率片源
 * 伪装成高帧率输出。
 */
@UnstableApi
final class Media3SharpenEffect implements GlEffect {
    static final float QUALITY_AMOUNT = 0.22f;
    private final float amount;

    Media3SharpenEffect(float amount) {
        if (!Float.isFinite(amount) || amount < 0 || amount > 0.5f) {
            throw new IllegalArgumentException("锐化强度必须在 0 到 0.5 之间");
        }
        this.amount = amount;
    }

    static List<Effect> effects(String mode, Consumer<String> backendReporter) {
        String normalized = Media3EnhancementPolicy.normalize(mode);
        if (Media3EnhancementPolicy.PERFORMANCE.equals(normalized)) {
            backendReporter.accept("contrast");
            // 轻量档不采样邻域，只用一个色彩矩阵 pass，作为过预算时的稳定回退。
            return Collections.<Effect>singletonList(new Contrast(0.04f));
        }
        if (Media3EnhancementPolicy.QUALITY.equals(normalized)) {
            return Collections.<Effect>singletonList(new Media3Anime4KEffect(backendReporter));
        }
        backendReporter.accept("off");
        return Collections.emptyList();
    }

    @Override
    public boolean isNoOp(int inputWidth, int inputHeight) {
        return amount <= 0;
    }

    @Override
    public GlShaderProgram toGlShaderProgram(Context context, boolean useHdr)
            throws VideoFrameProcessingException {
        return new SharpenProgram(amount);
    }

    private static final class SharpenProgram extends BaseGlShaderProgram {
        private static final String VERTEX_SHADER =
                "#version 100\n"
                        + "attribute vec4 aFramePosition;\n"
                        + "varying vec2 vTexSamplingCoord;\n"
                        + "void main() {\n"
                        + "  gl_Position = aFramePosition;\n"
                        + "  vTexSamplingCoord = aFramePosition.xy * 0.5 + 0.5;\n"
                        + "}\n";
        private static final String FRAGMENT_SHADER =
                "#version 100\n"
                        + "precision highp float;\n"
                        + "uniform sampler2D uTexSampler;\n"
                        + "uniform vec2 uTexelSize;\n"
                        + "uniform float uAmount;\n"
                        + "varying vec2 vTexSamplingCoord;\n"
                        + "void main() {\n"
                        + "  vec2 uv = vTexSamplingCoord;\n"
                        + "  vec4 center = texture2D(uTexSampler, uv);\n"
                        + "  vec4 blur = (\n"
                        + "    texture2D(uTexSampler, uv + vec2(uTexelSize.x, 0.0)) +\n"
                        + "    texture2D(uTexSampler, uv - vec2(uTexelSize.x, 0.0)) +\n"
                        + "    texture2D(uTexSampler, uv + vec2(0.0, uTexelSize.y)) +\n"
                        + "    texture2D(uTexSampler, uv - vec2(0.0, uTexelSize.y))\n"
                        + "  ) * 0.25;\n"
                        + "  vec3 color = max(center.rgb + (center.rgb - blur.rgb) * uAmount, 0.0);\n"
                        + "  gl_FragColor = vec4(color, center.a);\n"
                        + "}\n";
        private final GlProgram program;
        private final float amount;

        SharpenProgram(float amount) throws VideoFrameProcessingException {
            super(true, 1);
            this.amount = amount;
            try {
                program = new GlProgram(VERTEX_SHADER, FRAGMENT_SHADER);
                program.setBufferAttribute("aFramePosition",
                        GlUtil.getNormalizedCoordinateBounds(), GlUtil.HOMOGENEOUS_COORDINATE_VECTOR_SIZE);
            } catch (GlUtil.GlException failure) {
                throw new VideoFrameProcessingException("无法创建 Media3 画质增强着色器", failure);
            }
        }

        @Override
        public Size configure(int inputWidth, int inputHeight) throws VideoFrameProcessingException {
            if (inputWidth <= 0 || inputHeight <= 0) {
                throw new VideoFrameProcessingException("视频尺寸无效");
            }
            try {
                program.use();
                program.setFloatUniform("uAmount", amount);
                program.setFloatsUniform("uTexelSize",
                        new float[]{1f / inputWidth, 1f / inputHeight});
            } catch (GlUtil.GlException failure) {
                throw new VideoFrameProcessingException("无法配置 Media3 画质增强着色器", failure);
            }
            return new Size(inputWidth, inputHeight);
        }

        @Override
        public void drawFrame(int inputTexId, long presentationTimeUs)
                throws VideoFrameProcessingException {
            try {
                program.use();
                program.setSamplerTexIdUniform("uTexSampler", inputTexId, 0);
                program.bindAttributesAndUniforms();
                GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
                GlUtil.checkGlError();
            } catch (GlUtil.GlException failure) {
                throw new VideoFrameProcessingException(failure, presentationTimeUs);
            }
        }

        @Override
        public void release() throws VideoFrameProcessingException {
            try {
                program.delete();
            } catch (GlUtil.GlException failure) {
                throw new VideoFrameProcessingException("无法释放 Media3 画质增强着色器", failure);
            }
            super.release();
        }
    }
}
