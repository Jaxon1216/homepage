export const imageTypes = {
  "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/avif": "avif",
} as const;
export type ImageType = keyof typeof imageTypes;
export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

export function allowedImageType(value: string): value is ImageType {
  return Object.prototype.hasOwnProperty.call(imageTypes, value);
}
