export type DriveErrorCode =
  | "configuration"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "precondition_required"
  | "rate_limited"
  | "quota_exceeded"
  | "invalid_response"
  | "network"
  | "unsupported_media"
  | "file_too_large";

const FRIENDLY_MESSAGES: Record<DriveErrorCode, string> = {
  configuration: "Google Drive is not configured.",
  unauthorized: "Google Drive needs to be reconnected.",
  forbidden: "Google Drive did not allow this action.",
  not_found: "The requested Google Drive file was not found.",
  conflict: "This Drive file changed since it was loaded.",
  precondition_required:
    "Reload the Drive menu before saving or publishing.",
  rate_limited: "Google Drive is temporarily busy. Please try again.",
  quota_exceeded: "The Google Drive storage quota has been exceeded.",
  invalid_response: "Google Drive returned an unexpected response.",
  network: "Google Drive could not be reached.",
  unsupported_media: "This image type is not supported.",
  file_too_large: "This image is too large.",
};

export class DriveError extends Error {
  readonly code: DriveErrorCode;
  readonly status?: number;
  readonly retryable: boolean;

  constructor(
    code: DriveErrorCode,
    options: {
      status?: number;
      retryable?: boolean;
      cause?: unknown;
      message?: string;
    } = {},
  ) {
    super(options.message ?? FRIENDLY_MESSAGES[code], {
      cause: options.cause,
    });
    this.name = "DriveError";
    this.code = code;
    this.status = options.status;
    this.retryable = options.retryable ?? false;
  }
}

export function isDriveError(error: unknown): error is DriveError {
  return error instanceof DriveError;
}
