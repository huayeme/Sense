import { agentRuntime } from '../source/adapter/runtime.ts';
import { startSite } from '../source/backend/server.ts';

await agentRuntime(process.argv[2]);
const site = await startSite(process.argv[2]);
process.on('disconnect', () => site.close());
process.send(site.address().port);
