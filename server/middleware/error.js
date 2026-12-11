// Centralized Error Handling Middleware

export const notFound = (req, res, next) => {
  const error = new Error(`Route Not Found - ${req.originalUrl}`);
  res.status(404);
  next(error);
};

export const errorHandler = (err, req, res, next) => {
  let statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  let message = err.message;

  // Errors raised by Express itself (body too large, bad JSON, missing static file...) carry their own status.
  if (err.status >= 400 && err.status < 500) {
    statusCode = err.status;
    if (err.type === 'entity.too.large') message = 'That request is too large';
    else if (err.type === 'entity.parse.failed') message = 'The request body is not valid JSON';
    else if (statusCode === 404) message = 'Not found';
  }

  // Mongoose bad ObjectId
  if (err.name === 'CastError' && err.kind === 'ObjectId') {
    statusCode = 404;
    message = 'Resource not found with specified identifier';
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    statusCode = 400;
    const field = Object.keys(err.keyValue)[0];
    message = `Duplicate field value entered for '${field}'. Please use another value.`;
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    statusCode = 400;
    message = Object.values(err.errors).map(val => val.message).join(', ');
  }

  if (statusCode === 500 && process.env.NODE_ENV === 'production') {
    message = 'Something went wrong on the server';
  }

  res.status(statusCode).json({
    success: false,
    message,
    stack: process.env.NODE_ENV === 'production' || statusCode < 500 ? undefined : err.stack
  });
};
