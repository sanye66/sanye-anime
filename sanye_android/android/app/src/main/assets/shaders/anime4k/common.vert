precision highp float;
attribute vec4 aFramePosition;
varying vec2 v_texture_coord;
void main() {
  gl_Position = aFramePosition;
  v_texture_coord = aFramePosition.xy * 0.5 + 0.5;
}
