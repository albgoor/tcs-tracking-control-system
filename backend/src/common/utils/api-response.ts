export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T;
  message: string;
  errors: unknown[];
}

export function ok<T>(data: T, message = ''): ApiResponse<T> {
  return { success: true, data, message, errors: [] };
}

export function fail(
  message: string,
  errors: unknown[] = [],
): ApiResponse<null> {
  return { success: false, data: null, message, errors };
}
