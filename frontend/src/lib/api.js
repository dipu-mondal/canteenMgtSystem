const TOKEN_KEY = 'canteen.token';

export function getToken() {
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

let unauthorisedHandler = () => {};

export function onUnauthorised(handler) {
  unauthorisedHandler = handler;
}

export async function api(path, { method = 'GET', body, token } = {}) {
  const auth = token ?? getToken();
  console.log('API Request:', method, path, auth ? 'with auth' : 'no auth');
  // a file travels as multipart; anything else as json
  const multipart = body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body === undefined || multipart ? {} : { 'Content-Type': 'application/json' }),
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
    },
    body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
  });

  const text = await response.text();
  console.log('API Response:', response.status, path, text);
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    if (response.status === 401) {
      unauthorisedHandler();
    }

    const error = new Error(data?.message ?? `Request failed (${response.status})`);
    error.status = response.status;
    error.payload = data;
    throw error;
  }

  return data;
}
