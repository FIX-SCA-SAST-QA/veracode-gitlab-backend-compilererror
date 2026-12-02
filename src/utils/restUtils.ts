import axios, { AxiosRequestConfig, AxiosResponse } from 'axios';
import { isIP } from 'net';
import logMessage from './logging';
export const get = async <T>(url: string, headers?: Record<string, string>, config?: AxiosRequestConfig): Promise<T> => {
  try {
    const validatedUrl = isAllowedURL(url);
    if (!validatedUrl) {
      throw new Error("Invalid or unauthorized URL");
    }
    const response: AxiosResponse<T> = await axios.get(validatedUrl, {
      ...config,
      headers: {
        ...config?.headers,
        ...headers
      },
    });
    return response.data;
  } catch (error) {
    handleError(error);
    throw error;
  }
};

export const post = async <T, U>(url: string, data: U, headers?: Record<string, string>, config?: AxiosRequestConfig): Promise<AxiosResponse> => {
  try {
    const validatedUrl = isAllowedURL(url);
    if (!validatedUrl) {
      throw new Error("Invalid or unauthorized URL");
    }
    const response: AxiosResponse<T> = await axios.post(validatedUrl, data, {
      ...config,
      headers: {
        ...config?.headers,
        ...headers
      }
    });
    return response;
  } catch (error) {
    handleError(error);
    throw error;
  }
};

export const put = async <T, U>(url: string, data: U, config?: AxiosRequestConfig): Promise<T> => {
  try {
    const validatedUrl = isAllowedURL(url);
    if (!validatedUrl) {
      throw new Error("Invalid or unauthorized URL");
    }
    const response: AxiosResponse<T> = await axios.put(validatedUrl, data, config);
    return response.data;
  } catch (error) {
    handleError(error);
    throw error;
  }
};

export const del = async <T>(url: string, config?: AxiosRequestConfig): Promise<T> => {
  try {
    const validatedUrl = isAllowedURL(url);
    if (!validatedUrl) {
      throw new Error("Invalid or unauthorized URL");
    }
    const response: AxiosResponse<T> = await axios.delete(validatedUrl, config);
    return response.data;
  } catch (error) {
    handleError(error);
    throw error;
  }
};

export const handleError = (error: any) => {
  if (axios.isAxiosError(error)) {
    console.error('Axios error:', error.message);
    if (error.response) {
      console.error('Response data:', error.response.data);
      console.error('Response status:', error.response.status);
    }
  } else {
    console.error('Unknown error:', error);
  }
};

export const isAllowedURL = (url: string): string | null => {
  try {
    const parsedURL = new URL(url);
    if (isIP(parsedURL.hostname)) {
      logMessage('warn', `Blocked request to IP address: ${parsedURL.hostname}`);
      return null;
    }

    return parsedURL.toString();
  } catch (error) {
    //console.log("Error parsing URL", error)
    return null;
  }
}