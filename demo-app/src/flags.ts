import { Flagsmith } from 'flagsmith-nodejs';

const flagsmith = new Flagsmith({
  environmentKey: process.env.FLAGSMITH_ENVIRONMENT_KEY ?? '',
});

export async function getFlags() {
  return flagsmith.getEnvironmentFlags();
}
