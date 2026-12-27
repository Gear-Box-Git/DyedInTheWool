import './ui/style.css';
import type { MatchConfig } from './contracts.ts';
import type { MatchRunner } from './game/runner.ts';
import type { Sim } from './sim/sim.ts';
import { App } from './ui/app.ts';
import { codeFromUrl } from './ui/online.ts';
import { installFont } from './ui/font.ts';
import { lobbyModel, type NetLobby } from './ui/netlobby.ts';
import { createBot } from './game/bots.ts';
import { onlineScreen } from './ui/screens/online.ts';
import { titleScreen } from './ui/screens/title.ts';

declare global {
  interface Window {
    /** For automated playtests. */
    __game?: {
      app: App;
      readonly sim: Sim | null;
      readonly runner: MatchRunner | null;
      start(config: MatchConfig): void;
      skip(seconds: number): void;
    };
  }
}

// Online play is picked up if src/net is there. Once it always is, this can be a plain import of Lobby.
const net = Object.values(import.meta.glob<{ Lobby: new (o: { makeBot: typeof createBot }) => NetLobby }>('./net/index.ts', { eager: true }))[0];

async function boot(): Promise<void> {
  const root = document.querySelector<HTMLElement>('#app')!;
  await installFont();
  try {
    const app = new App(root, net ? lobbyModel(new net.Lobby({ makeBot: createBot })) : undefined);
    window.__game = {
      app,
      get sim() { return app.stage.sim; },
      get runner() { return app.stage.runner; },
      start: (config) => app.play({ config: () => config, from: () => titleScreen(app) }),
      skip: (s) => app.stage.skip(s),
    };
    if (codeFromUrl(location.hash)) app.go((a) => onlineScreen(a));
  } catch (e) {
    console.error(e);
    root.innerHTML = '<div class="sorry"><h1>No hill today</h1><p>This browser could not draw the field. It needs WebGL 2. Try a newer browser, or turn on hardware acceleration.</p></div>';
  }
}
void boot();
