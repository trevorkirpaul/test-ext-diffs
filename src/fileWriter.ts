import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { RecordingResult } from './types';

function slugFromUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname;
    const slug = pathname
      .replace(/^\//, '')
      .replace(/\//g, '-')
      .replace(/[^a-zA-Z0-9-]/g, '') || 'root';
    return slug;
  } catch {
    return 'recording';
  }
}

export async function writeFixture(result: RecordingResult): Promise<string> {
  const config = vscode.workspace.getConfiguration('demoRecorder');
  const outputDir = config.get<string>('outputDir', 'fixtures');

  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    throw new Error('No workspace folder open. Please open a folder first.');
  }

  const rootPath = workspaceFolders[0].uri.fsPath;
  const fullOutputDir = path.join(rootPath, outputDir);

  // Ensure the output directory exists
  if (!fs.existsSync(fullOutputDir)) {
    fs.mkdirSync(fullOutputDir, { recursive: true });
  }

  const slug = slugFromUrl(result.targetUrl);
  const timestamp = Date.now();
  const filename = `${slug}-${timestamp}.json`;
  const filePath = path.join(fullOutputDir, filename);

  const json = JSON.stringify(result, null, 2);
  fs.writeFileSync(filePath, json, 'utf-8');

  // Return a workspace-relative path for display
  return path.relative(rootPath, filePath);
}
