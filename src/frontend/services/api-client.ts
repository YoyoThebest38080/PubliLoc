export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  pagination?: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
  error?: {
    code: string;
    message: string;
    details?: unknown;
    correlationId?: string;
    timestamp?: string;
  };
  status?: number;
}

const TOKEN_STORAGE_KEY = 'publiloc_token';

export class ApiClient {
  private baseUrl: string;
  private memoryToken: string | null = null;

  constructor(baseUrl = '') {
    this.baseUrl = baseUrl;
  }

  getToken(): string | null {
    if (this.memoryToken) return this.memoryToken;
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem(TOKEN_STORAGE_KEY);
        if (stored) {
          this.memoryToken = stored;
          return stored;
        }
      } catch {
        // LocalStorage might be restricted
      }
    }
    return null;
  }

  setToken(token: string | null): void {
    this.memoryToken = token;
    if (typeof window !== 'undefined') {
      try {
        if (token) {
          localStorage.setItem(TOKEN_STORAGE_KEY, token);
        } else {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
        }
      } catch {
        // LocalStorage might be restricted
      }
      window.dispatchEvent(new CustomEvent('publiloc-auth-changed', { detail: { token } }));
    }
  }

  clearToken(): void {
    this.setToken(null);
  }

  private getHeaders(customHeaders: Record<string, string> = {}): Record<string, string> {
    const correlationId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).substring(2);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-correlation-id': correlationId,
      ...customHeaders,
    };
    const token = this.getToken();
    if (token && !headers['Authorization'] && !headers['authorization']) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }

  async get<T>(
    path: string,
    customHeaders: Record<string, string> = {},
    options?: { cache?: RequestCache },
  ): Promise<ApiResponse<T>> {
    // Étanchéité absolue : Les routes privées ou liées à l'authentification forcent toujours 'no-store'
    const isPrivate =
      path.startsWith('/api/auth') || path.startsWith('/api/users') || path.includes('/me');
    const cacheMode: RequestCache = options?.cache ?? (isPrivate ? 'no-store' : 'default');

    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'GET',
      headers: this.getHeaders(customHeaders),
      credentials: 'include',
      cache: cacheMode,
    });

    let data: ApiResponse<T>;
    try {
      data = (await response.json()) as ApiResponse<T>;
    } catch {
      data = {
        success: false,
        error: {
          code: 'INVALID_RESPONSE',
          message: response.statusText || 'Réponse invalide du serveur',
        },
      };
    }
    data.status = response.status;
    return data;
  }

  async post<T>(
    path: string,
    body: unknown,
    customHeaders: Record<string, string> = {},
  ): Promise<ApiResponse<T>> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: this.getHeaders(customHeaders),
      credentials: 'include',
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    let data: ApiResponse<T>;
    try {
      data = (await response.json()) as ApiResponse<T>;
    } catch {
      data = {
        success: false,
        error: {
          code: 'INVALID_RESPONSE',
          message: response.statusText || 'Réponse invalide du serveur',
        },
      };
    }
    data.status = response.status;
    return data;
  }

  async put<T>(
    path: string,
    body: unknown,
    customHeaders: Record<string, string> = {},
  ): Promise<ApiResponse<T>> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'PUT',
      headers: this.getHeaders(customHeaders),
      credentials: 'include',
      body: JSON.stringify(body),
      cache: 'no-store',
    });

    let data: ApiResponse<T>;
    try {
      data = (await response.json()) as ApiResponse<T>;
    } catch {
      data = {
        success: false,
        error: {
          code: 'INVALID_RESPONSE',
          message: response.statusText || 'Réponse invalide du serveur',
        },
      };
    }
    data.status = response.status;
    return data;
  }

  async patch<T>(
    path: string,
    body?: unknown,
    customHeaders: Record<string, string> = {},
  ): Promise<ApiResponse<T>> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'PATCH',
      headers: this.getHeaders(customHeaders),
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });

    let data: ApiResponse<T>;
    try {
      data = (await response.json()) as ApiResponse<T>;
    } catch {
      data = {
        success: false,
        error: {
          code: 'INVALID_RESPONSE',
          message: response.statusText || 'Réponse invalide du serveur',
        },
      };
    }
    data.status = response.status;
    return data;
  }

  async delete<T>(
    path: string,
    body?: unknown,
    customHeaders: Record<string, string> = {},
  ): Promise<ApiResponse<T>> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'DELETE',
      headers: this.getHeaders(customHeaders),
      credentials: 'include',
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });

    let data: ApiResponse<T>;
    try {
      data = (await response.json()) as ApiResponse<T>;
    } catch {
      data = {
        success: false,
        error: {
          code: 'INVALID_RESPONSE',
          message: response.statusText || 'Réponse invalide du serveur',
        },
      };
    }
    data.status = response.status;
    return data;
  }

  async upload<T>(
    path: string,
    formData: FormData,
    customHeaders: Record<string, string> = {},
  ): Promise<ApiResponse<T>> {
    const correlationId =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : Math.random().toString(36).substring(2);
    const headers: Record<string, string> = {
      'x-correlation-id': correlationId,
      ...customHeaders,
    };
    const token = this.getToken();
    if (token && !headers['Authorization'] && !headers['authorization']) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: formData,
      cache: 'no-store',
    });

    let data: ApiResponse<T>;
    try {
      data = (await response.json()) as ApiResponse<T>;
    } catch {
      data = {
        success: false,
        error: {
          code: 'INVALID_RESPONSE',
          message: response.statusText || 'Réponse invalide du serveur',
        },
      };
    }
    data.status = response.status;
    return data;
  }
}

export const apiClient = new ApiClient();
