export class CameraError extends Error {}

export async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new CameraError('Trình duyệt không cho dùng camera ở địa chỉ này. Hãy mở bằng http://localhost hoặc https.');
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, facingMode: 'user' },
    });
  } catch (e) {
    const name = (e as DOMException).name;
    if (name === 'NotAllowedError')
      throw new CameraError('Camera đang bị chặn. Bấm biểu tượng camera hoặc ổ khóa trên thanh địa chỉ, chọn "Cho phép", rồi thử lại.');
    if (name === 'NotFoundError') throw new CameraError('Không tìm thấy camera. Hãy cắm webcam rồi thử lại.');
    if (name === 'NotReadableError')
      throw new CameraError('Camera đang được ứng dụng khác dùng (Zoom, Meet...). Hãy tắt ứng dụng đó rồi thử lại.');
    throw new CameraError('Không mở được camera. Hãy thử lại.');
  }
}

export const closeCamera = (s: MediaStream | null) => s?.getTracks().forEach((t) => t.stop());
