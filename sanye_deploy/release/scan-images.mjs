import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTrivy } from '../audit-trivy.mjs';
import { candidateEvidence, imageEvidence } from './build.mjs';
import { compose, services, sha256 } from './prepare.mjs';

const scanner = 'Trivy 0.74.0';
const platform = 'linux/amd64';
const imageKeys = services.map(name => 'sanye_' + name);
const reportName = key => key + '.trivy.json';

function scanEvidence(output, manifest) {
  const entries = Object.entries(manifest.services ?? {});
  if (manifest.published !== true || manifest.platform !== platform ||
      entries.length !== imageKeys.length || imageKeys.some(key => !Object.hasOwn(manifest.services, key))) {
    throw new Error('Expected published linux/amd64 digests for all release images');
  }
  compose(manifest);
  const findings = [];
  const reports = {};
  for (const key of imageKeys) {
    const image = manifest.services[key].image;
    const bytes = readFileSync(join(output, reportName(key)));
    const report = parseTrivy(bytes);
    const config = report.Metadata?.ImageConfig;
    const observedDigests = report.Metadata?.RepoDigests;
    if (report.ArtifactName !== image || report.ArtifactType !== 'container_image' ||
        !Array.isArray(observedDigests) || !observedDigests.includes(image) ||
        config?.os !== 'linux' || config?.architecture !== 'amd64' ||
        config.config?.Labels?.['org.opencontainers.image.revision'] !== manifest.commit) {
      throw new Error('Image scan target does not match release digest, platform and revision: ' + key);
    }
    if (report.Results.length === 0) throw new Error('No image scan results: ' + key);
    for (const result of report.Results) {
      for (const finding of result.Vulnerabilities ?? []) {
        if (['HIGH', 'CRITICAL'].includes(finding.Severity)) {
          findings.push(key + ': ' + finding.Severity + ' ' + finding.VulnerabilityID + ' ' + finding.PkgName);
        }
      }
    }
    reports[key] = { image, sha256: sha256(bytes) };
  }
  if (findings.length) throw new Error('Image vulnerability gate failed:\n' + findings.join('\n'));
  return { scanner, platform, reports };
}

export function requireImageScans(output, manifest) {
  if (manifest.deployable !== true || !manifest.imageScans) throw new Error('Image scan evidence required');
  const verified = scanEvidence(output, manifest);
  if (manifest.imageScans.scanner !== verified.scanner || manifest.imageScans.platform !== verified.platform ||
      Object.keys(manifest.imageScans.reports ?? {}).length !== imageKeys.length ||
      imageKeys.some(key => manifest.imageScans.reports[key]?.image !== verified.reports[key].image ||
        manifest.imageScans.reports[key]?.sha256 !== verified.reports[key].sha256)) {
    throw new Error('Image scan evidence does not match release manifest');
  }
}

function publishedImages(output) {
  const bytes = readFileSync(join(output, 'published-images.json'));
  const manifest = JSON.parse(bytes);
  compose(manifest);
  if (manifest.published !== true || manifest.platform !== platform || Object.keys(manifest.services).length !== imageKeys.length) {
    throw new Error('Expected published linux/amd64 digests for all release images');
  }
  if (sha256(readFileSync(join(output, 'candidate.json'))) !== manifest.candidateSha256) {
    throw new Error('Candidate manifest changed after build');
  }
  const evidence = candidateEvidence(output, manifest.commit);
  if (Object.entries(evidence).some(([file, hash]) => manifest.evidence?.[file] !== hash)) {
    throw new Error('Candidate evidence changed after build');
  }
  for (const key of imageKeys) {
    const service = manifest.services[key];
    const recorded = imageEvidence(service.tag, readFileSync(join(output, key + '.build.json')));
    if (recorded.image !== service.image || recorded.buildMetadataSha256 !== service.buildMetadataSha256) {
      throw new Error('Build metadata changed after build: ' + key);
    }
  }
  return { manifest, publishedImagesSha256: sha256(bytes) };
}

export function scanImages(output, trivy = (args => execFileSync('trivy', args, { cwd: output, timeout: 300000, encoding: 'utf8' }))) {
  const { manifest, publishedImagesSha256 } = publishedImages(output);
  const version = trivy(['--version']).split(/\r?\n/)[0].trim();
  if (version !== 'Version: 0.74.0') throw new Error('Expected ' + scanner);
  const ignoreFile = join(output, 'image-scan.ignore');
  writeFileSync(ignoreFile, '', { flag: 'wx' });
  for (const key of imageKeys) {
    const path = join(output, reportName(key));
    if (existsSync(path)) throw new Error('Image scan report already exists: ' + key);
    try {
      trivy(['image', '--image-src', 'remote', '--platform', platform, '--scanners', 'vuln',
        '--format', 'json', '--ignorefile', ignoreFile, '--ignore-unfixed=false', '--output', path, '--exit-code', '0',
        '--severity', 'HIGH,CRITICAL', manifest.services[key].image]);
    } catch (error) {
      throw new Error('Trivy image scan could not complete: ' + key, { cause: error });
    }
  }
  const imageScans = scanEvidence(output, manifest);
  const release = { ...manifest, publishedImagesSha256, imageScans, deployable: true };
  writeFileSync(join(output, 'compose.json'), JSON.stringify(compose(release), null, 2) + '\n', { flag: 'wx' });
  writeFileSync(join(output, 'release.json'), JSON.stringify(release, null, 2) + '\n', { flag: 'wx' });
  return release;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [output] = process.argv.slice(2);
    if (!output) throw new Error('Usage: scan-images.mjs <candidate-directory>');
    scanImages(resolve(output));
    console.log('全部运行镜像通过漏洞门禁');
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
