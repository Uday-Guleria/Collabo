const API_BASE_URL = '/api';

class ApiService {
  getToken() {
    return localStorage.getItem('collabo_token');
  }

  async request(endpoint, options = {}) {
    const token = this.getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    };

    const config = {
      ...options,
      headers
    };

    try {
      let response = await fetch(`${API_BASE_URL}${endpoint}`, config);
      // A sleeping free host answers 502/503/504 while it wakes up. Reads are safe to retry once.
      if ([502, 503, 504].includes(response.status) && (options.method || 'GET') === 'GET') {
        await new Promise((r) => setTimeout(r, 2500));
        response = await fetch(`${API_BASE_URL}${endpoint}`, config);
      }
      let data;
      try {
        data = await response.json();
      } catch {
        throw new Error(response.ok ? 'Unexpected response from the server' : 'The server is waking up or unavailable. Try again in a moment.');
      }

      if (!response.ok) {
        throw new Error(data.message || `API error: ${response.status}`);
      }

      return data;
    } catch (err) {
      console.error(`API Error [${endpoint}]:`, err.message);
      throw err;
    }
  }

  get(endpoint) {
    return this.request(endpoint, { method: 'GET' });
  }

  post(endpoint, body) {
    return this.request(endpoint, {
      method: 'POST',
      body: JSON.stringify(body)
    });
  }

  put(endpoint, body) {
    return this.request(endpoint, {
      method: 'PUT',
      body: JSON.stringify(body)
    });
  }

  delete(endpoint) {
    return this.request(endpoint, { method: 'DELETE' });
  }
}

export const api = new ApiService();
export default api;
