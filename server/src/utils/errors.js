class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

function badRequest(message, details) {
  return new HttpError(400, message, details);
}

function notFound(message = 'Resource not found') {
  return new HttpError(404, message);
}

function forbidden(message = 'You do not have access to this resource') {
  return new HttpError(403, message);
}

function conflict(message, details) {
  return new HttpError(409, message, details);
}

module.exports = { HttpError, badRequest, notFound, forbidden, conflict };
