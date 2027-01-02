import { enableCompileCache } from 'node:module';

// Each test file still has its own process, module instances and agent directory.
enableCompileCache();
