export class RequestSecurityError extends Error {
  constructor(
    message: string,
    public readonly status = 403,
  ) {
    super(message);
    this.name = "RequestSecurityError";
  }
}

export function assertSameOriginMutation(request: Request): void {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())) {
    return;
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    throw new RequestSecurityError("Cross-site mutation requests are blocked.");
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    // Non-browser clients and tests may omit Origin. SameSite cookies still
    // protect authenticated browser mutations from cross-site POST requests.
    return;
  }

  const requestOrigin = new URL(request.url).origin;
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL
    ? new URL(process.env.NEXT_PUBLIC_APP_URL).origin
    : requestOrigin;

  if (origin !== requestOrigin && origin !== configuredOrigin) {
    throw new RequestSecurityError("The request origin is not allowed.");
  }
}

export function requestSecurityErrorResponse(error: unknown): Response | null {
  if (!(error instanceof RequestSecurityError)) {
    return null;
  }

  return Response.json(
    {
      error: {
        code: "REQUEST_BLOCKED",
        message: error.message,
      },
    },
    { status: error.status },
  );
}

type RateBucket = {
  count: number;
  resetAt: number;
};

const buckets = new Map<string, RateBucket>();

export function checkMemoryRateLimit(
  key: string,
  {
    limit,
    windowMs,
  }: {
    limit: number;
    windowMs: number;
  },
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const current = buckets.get(key);

  if (!current || current.resetAt <= now) {
    const fresh = { count: 1, resetAt: now + windowMs };
    buckets.set(key, fresh);
    return {
      allowed: true,
      remaining: Math.max(limit - 1, 0),
      resetAt: fresh.resetAt,
    };
  }

  current.count += 1;

  if (buckets.size > 2_000) {
    for (const [bucketKey, value] of buckets) {
      if (value.resetAt <= now) {
        buckets.delete(bucketKey);
      }
    }
  }

  return {
    allowed: current.count <= limit,
    remaining: Math.max(limit - current.count, 0),
    resetAt: current.resetAt,
  };
}

export function getClientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const client = forwarded?.split(",")[0]?.trim();
  return client || request.headers.get("x-real-ip") || "anonymous";
}

