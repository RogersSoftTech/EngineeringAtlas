const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || 'dist/engineering-atlas/browser');
const config = JSON.parse(fs.readFileSync(path.join(root, 'staticwebapp.config.json'), 'utf8'));
assert.equal(config.platform?.apiRuntime,'dotnet-isolated:10.0');
const apiRoute=config.routes.findIndex(r=>r.route==='/api/*');
const publicRoute=config.routes.findIndex(r=>r.route==='/*');
assert.ok(apiRoute>=0 && publicRoute>apiRoute,'The private API rule must precede the public site rule');
assert.deepEqual(config.routes[apiRoute]?.allowedRoles,['atlas_reader']);
assert.deepEqual(config.routes[publicRoute]?.allowedRoles,['anonymous']);
assert.ok(fs.existsSync(path.join(root, 'index.html')), 'Build output is missing index.html');
assert.ok(fs.existsSync(path.join(root, 'access-denied.html')), 'Missing access-denied page');
assert.equal(config.navigationFallback?.rewrite, '/index.html', 'Path routes require SPA navigation fallback');
assert.ok(config.navigationFallback?.exclude?.includes('/api/*'), 'Navigation fallback must exclude the API');
assert.ok(config.navigationFallback?.exclude?.includes('/.auth/*'), 'Navigation fallback must exclude authentication routes');
assert.equal(config.responseOverrides?.['401']?.statusCode, 302);
assert.match(config.responseOverrides?.['401']?.redirect ?? '', /^\/\.auth\/login\/github/);
assert.equal(config.responseOverrides?.['403']?.rewrite, '/access-denied.html');
const matches = (rule, url) => rule.route.endsWith('*') ? url.startsWith(rule.route.slice(0, -1)) : rule.route === url;
const files = [];
function walk(directory) {
  for (const entry of fs.readdirSync(directory, {withFileTypes:true})) {
    const absolute=path.join(directory,entry.name);
    assert.ok(!entry.isSymbolicLink(), 'Deployment output must not contain symbolic links');
    if(entry.isDirectory())walk(absolute);else files.push('/'+path.relative(root,absolute).split(path.sep).join('/'));
  }
}
walk(root);
for(const file of files) {
  const rule=config.routes.find(r=>matches(r,file));
  assert.deepEqual(rule?.allowedRoles,['anonymous'], 'Public site assets must allow anonymous access: '+file);
}
assert.deepEqual(config.routes.find(r=>matches(r,'/'))?.allowedRoles,['anonymous']);
assert.deepEqual(config.routes.find(r=>matches(r,'/api/learning/session'))?.allowedRoles,['atlas_reader']);
const courses=files.filter(f=>/^\/courses\/.+\.json$/.test(f));
assert.equal(courses.length,50,'Expected all 50 course assets in the deployment package');
console.log('Verified production index, 50 public course assets, and protected API routing for '+files.length+' files.');
if(process.argv[3]){
  const api=path.resolve(process.argv[3]);
  for(const file of ['host.json','worker.config.json','EngineeringAtlas.Api.dll','.azurefunctions/Microsoft.Azure.WebJobs.Extensions.FunctionMetadataLoader.dll'])assert.ok(fs.existsSync(path.join(api,file)),'Missing managed API deployment file: '+file);
  const worker=JSON.parse(fs.readFileSync(path.join(api,'worker.config.json'),'utf8'));
  assert.equal(worker.description.language,'dotnet-isolated');
  assert.equal(worker.description.workerIndexing,'true','The .NET worker must discover the API functions');
  console.log('Verified published .NET 10 managed API.');
}
