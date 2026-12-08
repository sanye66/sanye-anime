/**
 * CPU 运动估计每帧都要把 ImageBitmap 转为 RGBA 像素。画布和 2D 上下文只在尺寸变化时重建，
 * 避免逐帧重新查询上下文并重复应用 willReadFrequently 选项。
 */
export class ReusableImageReader {
  private canvas: OffscreenCanvas | null = null
  private context: OffscreenCanvasRenderingContext2D | null = null

  read(bitmap: ImageBitmap): Uint8ClampedArray {
    if (!this.canvas || this.canvas.width !== bitmap.width || this.canvas.height !== bitmap.height) {
      this.canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const context = this.canvas.getContext('2d', { willReadFrequently: true })
      if (!context) throw new Error('无法创建运动估计像素读取上下文')
      this.context = context
    }
    const context = this.context
    if (!context) throw new Error('运动估计像素读取上下文不可用')
    context.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height)
    return context.getImageData(0, 0, bitmap.width, bitmap.height).data
  }
}
