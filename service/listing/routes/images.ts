import { Buffer } from "node:buffer";
import mongoose, { isValidObjectId } from "mongoose";
import { type Service, ServiceRouter } from "@common/service.ts";
import { requireAuth } from "@common/auth.ts";
import { fail } from "@common/http.ts";

// listing photos are stored in GridFS, a listing's images point at /api/v1/listings/images/<id>
export const IMAGE_PATH = "/api/v1/listings/images";
export const IMAGE_URL = /^\/api\/v1\/listings\/images\/([a-f0-9]{24})$/;
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const BUCKET = "listingImages";

// checked by their first bytes, not the file name or type (no SVG, it can carry script)
const FORMATS = [
    { type: "image/jpeg", matches: (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    { type: "image/png", matches: (b: Uint8Array) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
    { type: "image/gif", matches: (b: Uint8Array) => text(b, 0, 4) === "GIF8" },
    { type: "image/webp", matches: (b: Uint8Array) => text(b, 0, 4) === "RIFF" && text(b, 8, 12) === "WEBP" },
];

function bucket() {
    return new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: BUCKET });
}

// /api/v1/listings/images -- listing photos
export class ImageRouter extends ServiceRouter {
    constructor(service: Service) {
        super(service, IMAGE_PATH);

        // multipart, one `image` file
        this.router.post("/", requireAuth, async (ctx) => {
            let file: FormDataEntryValue | null = null;
            try {
                file = (await ctx.request.body.formData()).get("image");
            } catch {
                // not multipart, or cut off
            }
            if (!(file instanceof File)) return fail(ctx, 400, "Attach a photo as the `image` field.");
            if (file.size > IMAGE_MAX_BYTES) return fail(ctx, 413, "Photos can be up to 5 MB.");

            const bytes = new Uint8Array(await file.arrayBuffer());
            const format = FORMATS.find((f) => f.matches(bytes));
            if (!format) return fail(ctx, 415, "Use a JPEG, PNG, WebP or GIF photo.");

            const user = ctx.state.user;
            const upload = bucket().openUploadStream(file.name.slice(0, 200) || "photo", {
                metadata: { uploader: user._id, school: user.school, contentType: format.type },
            });
            await new Promise<void>((resolve, reject) => {
                upload.once("finish", () => resolve());
                upload.once("error", reject);
                upload.end(Buffer.from(bytes));
            });

            const id = String(upload.id);
            ctx.response.status = 201;
            ctx.response.body = { success: true, image: { id, url: `${IMAGE_PATH}/${id}` } };
        });

        // only for students at the uploader's school
        this.router.get("/:id", requireAuth, async (ctx) => {
            const id = ctx.params.id;
            const info = isValidObjectId(id) ? await bucket().find({ _id: new mongoose.Types.ObjectId(id) }).next() : null;
            if (!info?.metadata || info.metadata.school !== ctx.state.user.school) return fail(ctx, 404, "Photo not found.");

            const chunks: Uint8Array[] = [];
            for await (const chunk of bucket().openDownloadStream(info._id)) chunks.push(chunk);
            ctx.response.headers.set("Content-Type", info.metadata.contentType);
            ctx.response.headers.set("X-Content-Type-Options", "nosniff");
            // a photo never changes at its id
            ctx.response.headers.set("Cache-Control", "private, max-age=31536000, immutable");
            ctx.response.body = Buffer.concat(chunks);
        });
    }
}

// urls of uploaded photos that aren't this user's
export async function notOwnImages(urls: string[], userId: mongoose.Types.ObjectId): Promise<string[]> {
    const ids = urls.map((url) => url.match(IMAGE_URL)?.[1]).filter((id): id is string => Boolean(id));
    if (!ids.length) return [];
    const own = await bucket()
        .find({ _id: { $in: ids.map((id) => new mongoose.Types.ObjectId(id)) }, "metadata.uploader": userId })
        .toArray();
    const ownIds = new Set(own.map((file) => String(file._id)));
    return ids.filter((id) => !ownIds.has(id));
}

function text(bytes: Uint8Array, from: number, to: number): string {
    return String.fromCharCode(...bytes.slice(from, to));
}
