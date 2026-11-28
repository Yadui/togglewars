import { Flagsmith } from '@flagsmith/nodejs';

export const flagsmith = new Flagsmith({
  environmentKey: process.env.FLAGSMITH_ENVIRONMENT_KEY ?? '',
  enableEvents: true, // exposures + conversion events for Flagsmith Experimentation
});

export async function getFlags() {
  return flagsmith.getEnvironmentFlags();
}
