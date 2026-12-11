// code: quota | blocked | unavailable | timeout | misconfigured | bad_response | bad_request
export class AIError extends Error {
  constructor(code, message, { cause } = {}) {
    super(message);
    this.name = 'AIError';
    this.code = code;
    if (cause) this.cause = cause;
  }
}

export const HTTP_STATUS = { quota: 429, blocked: 422, unavailable: 502, timeout: 504, misconfigured: 502, bad_response: 502, bad_request: 400 };
