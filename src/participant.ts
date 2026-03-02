import * as vscode from 'vscode';
import { RecordingArgs, RecorderConfig } from './types';
import { record } from './recorder';
import { writeFixture } from './fileWriter';

function parseArgs(prompt: string): RecordingArgs | null {
  // Remove the leading "record" command if present
  const text = prompt.replace(/^\s*record\s+/i, '').trim();

  if (!text) {
    return null;
  }

  // Extract the URL (first token that looks like a URL)
  const tokens = text.split(/\s+/);
  let url: string | undefined;
  let loginUrl: string | undefined;
  let username: string | undefined;
  let password: string | undefined;

  for (const token of tokens) {
    if (token.startsWith('--login-url=')) {
      loginUrl = token.replace('--login-url=', '');
    } else if (token.startsWith('--username=')) {
      username = token.replace('--username=', '');
    } else if (token.startsWith('--password=')) {
      password = token.replace('--password=', '');
    } else if (token.startsWith('http://') || token.startsWith('https://')) {
      url = token;
    }
  }

  if (!url) {
    return null;
  }

  return { url, loginUrl, username, password };
}

function getConfig(): RecorderConfig {
  const config = vscode.workspace.getConfiguration('demoRecorder');
  return {
    headless: config.get<boolean>('headless', true),
    networkIdleTimeout: config.get<number>('networkIdleTimeout', 2000),
    stripSensitiveHeaders: config.get<boolean>('stripSensitiveHeaders', false),
    ignoredUrlPatterns: config.get<string[]>('ignoredUrlPatterns', []),
    captureStaticAssets: config.get<boolean>('captureStaticAssets', false),
  };
}

export function createChatHandler(): vscode.ChatRequestHandler {
  return async (
    request: vscode.ChatRequest,
    _context: vscode.ChatContext,
    stream: vscode.ChatResponseStream,
    token: vscode.CancellationToken
  ): Promise<void> => {
    const prompt = request.prompt.trim();

    // Validate the command
    if (!prompt.toLowerCase().startsWith('record')) {
      stream.markdown(
        '**Usage:** `@demo-recorder record <url> [--username=<user> --password=<pass>] [--login-url=<url>]`\n\n' +
        'Example:\n```\n@demo-recorder record https://qa.example.com/dashboard --username=alice --password=secret\n```'
      );
      return;
    }

    const args = parseArgs(prompt);
    if (!args) {
      stream.markdown(
        '**Error:** Could not parse a valid URL from your message.\n\n' +
        'Please provide a URL starting with `http://` or `https://`.'
      );
      return;
    }

    const config = getConfig();

    stream.progress('Starting recording...');

    try {
      if (token.isCancellationRequested) {
        stream.markdown('Recording cancelled.');
        return;
      }

      const result = await record(args, config, (msg) => {
        stream.progress(msg);
      });

      if (token.isCancellationRequested) {
        stream.markdown('Recording cancelled.');
        return;
      }

      const relativePath = await writeFixture(result);

      stream.markdown(
        `**Recording complete!**\n\n` +
        `- **URL:** ${args.url}\n` +
        `- **Requests captured:** ${result.requests.length}\n` +
        `- **Saved to:** \`${relativePath}\`\n`
      );
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      stream.markdown(`**Recording failed:** ${message}`);
    }
  };
}
