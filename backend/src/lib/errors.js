class AppError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.extra = extra;
  }
}

const badRequest = (message = "bad request", extra) => new AppError(400, message, extra);
const notFound = (message = "not found", extra) => new AppError(404, message, extra);
const conflict = (message = "conflict", extra) => new AppError(409, message, extra);

module.exports = { AppError, badRequest, notFound, conflict };
