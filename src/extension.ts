import * as vscode from 'vscode';
import { createChatHandler } from './participant';

export function activate(context: vscode.ExtensionContext) {
  const participant = vscode.chat.createChatParticipant(
    'demo-recorder',
    createChatHandler()
  );

  participant.iconPath = new vscode.ThemeIcon('record');

  context.subscriptions.push(participant);
}

export function deactivate() {}
