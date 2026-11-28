export interface Config {
  apiUrl: string;
  apiKey: string;
  projectId: number;
}

export function loadConfig(): Config {
  const apiUrl = (process.env.FLAGSMITH_API_URL || 'https://api.flagsmith.com/api/v1').replace(/\/$/, '');
  const apiKey = process.env.FLAGSMITH_API_KEY ?? '';
  const projectId = Number(process.env.FLAGSMITH_PROJECT_ID);
  if (!apiKey) fail('FLAGSMITH_API_KEY is not set (Organisation Settings > API Access).');
  if (!projectId) fail('FLAGSMITH_PROJECT_ID is not set (the number in /project/<id>/ in the dashboard URL).');
  return { apiUrl, apiKey, projectId };
}

export function fail(msg: string): never {
  console.error(`deadflag: ${msg}`);
  process.exit(1);
}
