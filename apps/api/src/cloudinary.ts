import { v2 as cloudinary } from "cloudinary";
import { HttpError } from "./http.js";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export const uploadsConfigured = () =>
  Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

/** Checks the file's own bytes, because the name and declared type come from the client. */
export function isSupportedImage(file: Buffer) {
  const jpeg = file.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  const png = file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = file.toString("latin1", 0, 4) === "RIFF" && file.toString("latin1", 8, 12) === "WEBP";
  return jpeg || png || webp;
}

export async function uploadProductImage(file: Buffer, shopId: string) {
  try {
    return await new Promise<{ url: string; publicId: string }>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          {
            folder: `gebeya/${shopId}`,
            resource_type: "image",
            allowed_formats: ["jpg", "png", "webp"],
            transformation: { width: 1600, height: 1600, crop: "limit", quality: "auto" },
            timeout: 30_000,
          },
          (error, result) =>
            result ? resolve({ url: result.secure_url, publicId: result.public_id }) : reject(error),
        )
        .end(file);
    });
  } catch (error) {
    console.error("Cloudinary upload failed:", (error as { message?: string })?.message);
    throw new HttpError(502, "The image could not be uploaded. Please try again.");
  }
}

/** Best effort: a leftover image must not block the seller's change. */
export async function deleteImage(publicId: string) {
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (error) {
    console.error("Cloudinary delete failed:", (error as { message?: string })?.message);
  }
}
