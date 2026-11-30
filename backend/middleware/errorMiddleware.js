function notFound(req, res, next) {
  const error = new Error(`Not Found - ${req.originalUrl}`);
  res.statusCode = 404;
  next(error);
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const statusCode = err.statusCode
    || (err.name === 'MulterError' && err.code === 'LIMIT_FILE_SIZE' ? 413 : null)
    || (err.name === 'MulterError' ? 400 : null)
    || (res.statusCode !== 200 ? res.statusCode : 500);

  return res.status(statusCode).json({
    message: err.message,
    stack: process.env.NODE_ENV === 'production' ? null : err.stack,
  });
}

module.exports = { notFound, errorHandler };
