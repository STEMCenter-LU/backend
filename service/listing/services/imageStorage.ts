import { ensureDir } from "jsr:@std/fs";

const UPLOAD_DIRECTORY = "./uploads"
const MAX_SIZE = 5 * 1024 * 1024;
const ALLOWED_TYPES: Record<string, string> = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
};

export class ImageError extends Error {}

export async function saveImage(image: File): Promise<string> {
    const extension = ALLOWED_TYPES[image.type];
    if (!extension) throw new ImageError("Only JPEG, PNG, or WebP images allowed");
    if (image.size > MAX_SIZE) throw new ImageError("Image must be under 5 MB");
    await ensureDir(UPLOAD_DIRECTORY);
    const filename = `${crypto.randomUUID()}${extension}`;
    await Deno.writeFile(`${UPLOAD_DIRECTORY}/${filename}`, new Uint8Array(await image.arrayBuffer()));
    return `/uploads/${filename}`;
}

export async function deleteImage(imageUrl: string) {
    const filename = imageUrl.replace("/uploads/", "");
    await Deno.remove(`${UPLOAD_DIRECTORY}/${filename}`).catch(() => {});
}