/**
 * An error with an HTTP status and a message that is safe to show the user.
 * Routes throw it, and the error handler in index.ts turns it into the response.
 */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
