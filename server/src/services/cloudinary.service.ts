import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';

function isCloudinaryConfigured(): boolean {
  return Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET,
  );
}

export async function uploadEventBanner(
  buffer: Buffer,
  filename: string,
): Promise<{ url: string; publicId?: string }> {
  if (!isCloudinaryConfigured()) {
    // Clean deterministic placeholder fallback for local dev without Cloudinary creds
    const safeName = encodeURIComponent(filename.replace(/[^a-zA-Z0-9._-]/g, '_'));
    return {
      url: `https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1400&q=80&tag=${safeName}`,
    };
  }

  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
  });

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'gather/events',
        resource_type: 'image',
        transformation: [{ width: 1600, height: 900, crop: 'limit', fetch_format: 'auto' }],
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error('Cloudinary upload failed'));
          return;
        }
        resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );
    stream.end(buffer);
  });
}
