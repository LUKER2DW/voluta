// Node runs the music and import tests without Vite's environment.
export const baseUrl = import.meta.env?.BASE_URL ?? '/'
export const onPages = import.meta.env?.MODE === 'pages'
