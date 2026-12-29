import { BadRequestException } from "@nestjs/common";

export function jpgOrPng(photo: Express.Multer.File | undefined) {
  if (!photo || photo.size > 3 * 1024 * 1024)
    throw new BadRequestException("Use uma foto JPG ou PNG de até 3 MB.");
  const png = photo.buffer
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg =
    photo.buffer[0] === 255 &&
    photo.buffer[1] === 216 &&
    photo.buffer[2] === 255;
  if (!png && !jpeg) throw new BadRequestException("Use uma foto JPG ou PNG.");
  return {
    bytes: photo.buffer,
    mimeType: png ? "image/png" : "image/jpeg",
    fileName: png ? "foto.png" : "foto.jpg",
  };
}

export function photoContentType(bytes: Buffer) {
  return bytes
    .subarray(0, 8)
    .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    ? "image/png"
    : "image/jpeg";
}
