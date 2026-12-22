import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inventory, pinnedImage, sha256 } from './prepare.mjs';

export function candidateEvidence(output, commit) {
  const files = ['ci-evidence.json', 'trivy-report.json', 'trivy-conclusion.txt', 'sbom.cdx.json'];
  return Object.fromEntries(files.map(file => {
    const bytes = readFileSync(join(output, file));
    if (bytes.length === 0) throw new Error('Empty candidate evidence: ' + file);
    if (file === 'ci-evidence.json' && JSON.parse(bytes).commit !== commit) throw new Error('CI evidence commit mismatch');
    return [file, sha256(bytes)];
  }));
}

export function imageEvidence(tag, bytes) {
  const report = JSON.parse(bytes);
  const digest = report['containerimage.digest'];
  const descriptor = report['containerimage.descriptor'];
  if (descriptor && descriptor.digest !== digest) throw new Error('Buildx image descriptor digest mismatch');
  const image = pinnedImage(tag.slice(0, tag.lastIndexOf(':')) + '@' + digest);
  return { image, buildMetadataSha256: sha256(bytes) };
}

function build(output, publish, bindEvidence) {
  const candidateBytes = readFileSync(join(output, 'candidate.json'));
  const candidate = JSON.parse(candidateBytes);
  const manifest = {
    ...candidate,
    candidateSha256: sha256(candidateBytes),
    ...(bindEvidence ? { evidence: candidateEvidence(output, candidate.commit) } : {}),
    workflowRun: process.env.GITHUB_RUN_ID ?? null,
    workflowRunAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
    published: publish,
    deployable: false,
  };
  for (const [key, service] of Object.entries(candidate.services)) {
    const context = join(output, key.slice('sanye_'.length));
    if (JSON.stringify(inventory(context)) !== JSON.stringify(service.inputs)) throw new Error(`Build input changed: ${key}`);
    pinnedImage(service.baseImage);
    const metadata = join(output, `${key}.build.json`);
    execFileSync('docker', ['buildx', 'build', '--platform', candidate.platform,
      ...(publish ? ['--provenance=mode=min', '--sbom=true'] : []),
      '--build-arg', `BASE_IMAGE=${service.baseImage}`, '--label', `org.opencontainers.image.revision=${candidate.commit}`,
      '--tag', service.tag, '--metadata-file', metadata, publish ? '--push' : '--load', context], { stdio: 'inherit', timeout: 1800000 });
    manifest.services[key] = { ...service, ...imageEvidence(service.tag, readFileSync(metadata)) };
  }
  const file = publish ? 'published-images.json' : 'local-images.json';
  writeFileSync(join(output, file), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  console.log(publish ? '候选摘要已登记，等待镜像扫描' : '本地构建完成');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [output, ...flags] = process.argv.slice(2);
  if (!output || flags.some(flag => !['--push', '--candidate-evidence'].includes(flag))) {
    throw new Error('Usage: build.mjs <candidate-directory> [--push] [--candidate-evidence]');
  }
  build(resolve(output), flags.includes('--push'), flags.includes('--candidate-evidence'));
}
