import "server-only";

import { createHash } from "node:crypto";

import { Unzip, UnzipInflate } from "fflate";
import { z } from "zod";

import { publicMenuSchema } from "./schemas";
import type { PublicMenu } from "./types";

export const MAX_PUBLIC_MENU_BYTES = 2 * 1024 * 1024;
export const MAX_PUBLIC_MENU_MANIFEST_BYTES = 8 * 1024;
export const MAX_PUBLIC_MENU_ARCHIVE_BYTES = 3 * 1024 * 1024;

const MENU_ENTRY = "published-menu.json";
const MANIFEST_ENTRY = "manifest.json";
const EXPECTED_ENTRIES = new Set([MENU_ENTRY, MANIFEST_ENTRY]);

export const publishedMenuArchiveManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    format: z.literal("cafe-digital-menu-publish"),
    revision: z.number().int().positive(),
    publishedAt: z.string().datetime({ offset: true }),
    menuPath: z.literal(MENU_ENTRY),
    menuSha256: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

export type PublishedMenuArchiveManifest = z.infer<
  typeof publishedMenuArchiveManifestSchema
>;

export type ParsedPublishedMenuArchive = {
  menu: PublicMenu;
  manifest: PublishedMenuArchiveManifest;
};

function archiveError(message: string, cause?: unknown): Error {
  return new Error(message, cause === undefined ? undefined : { cause });
}

function concatChunks(chunks: readonly Uint8Array[], size: number): Uint8Array {
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function decodeUtf8(bytes: Uint8Array, name: string): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    throw archiveError(`${name} is not valid UTF-8.`, error);
  }
}

function parseJson(bytes: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(decodeUtf8(bytes, name)) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw archiveError(`${name} is not valid JSON.`, error);
    }
    throw error;
  }
}

/**
 * Extracts the two-file publication format without writing anything to disk.
 * Entry names, counts, advertised sizes, streamed output, and compression
 * methods are bounded before the payload is accepted.
 */
export function parsePublishedMenuArchive(
  input: Uint8Array,
): ParsedPublishedMenuArchive {
  if (
    input.byteLength === 0 ||
    input.byteLength > MAX_PUBLIC_MENU_ARCHIVE_BYTES
  ) {
    throw archiveError("The published menu archive is empty or too large.");
  }

  const extracted = new Map<string, Uint8Array>();
  const seen = new Set<string>();
  let totalOutputBytes = 0;
  let failure: Error | null = null;

  const fail = (message: string, cause?: unknown) => {
    failure ??= archiveError(message, cause);
  };

  const unzipper = new Unzip((file) => {
    if (failure) return;
    if (!EXPECTED_ENTRIES.has(file.name)) {
      fail("The published menu archive contains an unexpected entry.");
      return;
    }
    if (seen.has(file.name)) {
      fail("The published menu archive contains a duplicate entry.");
      return;
    }
    seen.add(file.name);

    const entryLimit =
      file.name === MENU_ENTRY
        ? MAX_PUBLIC_MENU_BYTES
        : MAX_PUBLIC_MENU_MANIFEST_BYTES;
    if (
      file.originalSize === undefined ||
      file.size === undefined ||
      !Number.isSafeInteger(file.originalSize) ||
      !Number.isSafeInteger(file.size) ||
      file.originalSize <= 0 ||
      file.originalSize > entryLimit ||
      file.size < 0 ||
      file.size > MAX_PUBLIC_MENU_ARCHIVE_BYTES
    ) {
      fail("The published menu archive has an invalid entry size.");
      return;
    }
    if (file.compression !== 0 && file.compression !== 8) {
      fail("The published menu archive uses an unsupported compression method.");
      return;
    }

    const chunks: Uint8Array[] = [];
    let entryBytes = 0;
    file.ondata = (error, chunk, final) => {
      if (failure) {
        file.terminate();
        return;
      }
      if (error) {
        fail("The published menu archive could not be decompressed.", error);
        return;
      }

      entryBytes += chunk.byteLength;
      totalOutputBytes += chunk.byteLength;
      if (
        entryBytes > entryLimit ||
        entryBytes > file.originalSize! ||
        totalOutputBytes >
          MAX_PUBLIC_MENU_BYTES + MAX_PUBLIC_MENU_MANIFEST_BYTES
      ) {
        file.terminate();
        fail("The published menu archive expands beyond its allowed size.");
        return;
      }
      chunks.push(chunk);

      if (final) {
        if (entryBytes !== file.originalSize) {
          fail("The published menu archive entry size does not match its header.");
          return;
        }
        extracted.set(file.name, concatChunks(chunks, entryBytes));
      }
    };

    try {
      file.start();
    } catch (error) {
      fail("The published menu archive could not be decompressed.", error);
    }
  });
  unzipper.register(UnzipInflate);

  try {
    unzipper.push(input, true);
  } catch (error) {
    fail("The published menu archive is malformed.", error);
  }

  if (failure) throw failure;
  if (
    seen.size !== EXPECTED_ENTRIES.size ||
    extracted.size !== EXPECTED_ENTRIES.size
  ) {
    throw archiveError(
      "The published menu archive must contain published-menu.json and manifest.json.",
    );
  }

  const menuBytes = extracted.get(MENU_ENTRY)!;
  const manifestBytes = extracted.get(MANIFEST_ENTRY)!;
  const manifest = publishedMenuArchiveManifestSchema.parse(
    parseJson(manifestBytes, MANIFEST_ENTRY),
  );
  const digest = createHash("sha256").update(menuBytes).digest("hex");
  if (digest !== manifest.menuSha256) {
    throw archiveError("The published menu archive hash does not match.");
  }

  const menu = publicMenuSchema.parse(parseJson(menuBytes, MENU_ENTRY));
  if (
    menu.revision !== manifest.revision ||
    menu.publishedAt !== manifest.publishedAt
  ) {
    throw archiveError(
      "The published menu archive manifest does not match the menu revision.",
    );
  }

  return { menu, manifest };
}
