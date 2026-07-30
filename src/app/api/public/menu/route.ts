import { DriveError } from "@/lib/drive/errors";
import { getPublicMenu } from "@/lib/menu/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function unavailableResponse(error: unknown): Response {
  const message =
    error instanceof DriveError
      ? error.message
      : "The public menu is temporarily unavailable.";

  return Response.json(
    {
      error: {
        code: "PUBLIC_MENU_UNAVAILABLE",
        message,
      },
    },
    {
      status: 503,
      headers: {
        "cache-control": "no-store",
        "retry-after": "60",
      },
    },
  );
}

export async function GET(request: Request) {
  try {
    const menu = await getPublicMenu();
    const etag = `"menu-v${menu.schemaVersion}-r${menu.revision}"`;

    if (request.headers.get("if-none-match") === etag) {
      return new Response(null, {
        status: 304,
        headers: {
          etag,
          "cache-control":
            "public, max-age=0, s-maxage=60, stale-while-revalidate=86400",
        },
      });
    }

    return Response.json(menu, {
      headers: {
        etag,
        "cache-control":
          "public, max-age=0, s-maxage=60, stale-while-revalidate=86400",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return unavailableResponse(error);
  }
}

