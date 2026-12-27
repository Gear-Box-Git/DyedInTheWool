import './ui/style.css';
import type { MatchConfig } from './contracts.ts';
import type { MatchRunner } from './game/runner.ts';
import type { Sim } from './sim/sim.ts';
import { App } from './ui/app.ts';
import { codeFromUrl } from './ui/online.ts';
import { installFont } from './ui/font.ts';
import { lobbyModel } from './ui/netlobby.ts';
import { createBot } from './game/bots.ts';
import { Lobby } from './net/index.ts';
import { MAPS } from './maps.ts';
import { DROVE } from './drove/levels.ts';
import { onlineScreen } from './ui/screens/online.ts';
import { titleScreen } from './ui/screens/title.ts';

declare global {
  interface Window {
    /** For automated playtests. */
    __game?: {
      app: App;
      readonly maps: typeof MAPS;
      readonly drove: typeof DROVE;
      readonly sim: Sim | null;
      readonly runner: MatchRunner | null;
      readonly net: Lobby;
      start(config: MatchConfig): void;
      skip(seconds: number): void;
    };
  }
}

async function boot(): Promise<void> {
  const root = document.querySelector<HTMLElement>('#app')!;
  // Safari takes a pinch for a zoom whatever the page says.
  for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });
  await installFont();
  try {
    const net = new Lobby({ makeBot: createBot }), app = new App(root, lobbyModel(net));
    window.__game = {
      app, net, maps: MAPS, drove: DROVE,
      get sim() { return app.stage.sim; },
      get runner() { return app.stage.runner; },
      start: (config) => app.play({ config: () => config, from: () => titleScreen(app) }),
      skip: (s) => app.stage.skip(s),
    };
    const knock = () => { if (codeFromUrl(location.hash) && app.lobby.state === 'closed' && !app.stage.playing) app.go((a) => onlineScreen(a)); };
    // A link opened in a tab that already has the game only changes the end of the address.
    window.addEventListener('hashchange', knock);
    knock();
  } catch (e) {
    console.error(e);
    root.innerHTML = '<div class="sorry"><h1>No hill today</h1><p>This browser could not draw the field. It needs WebGL 2. Try a newer browser, or turn on hardware acceleration.</p></div>';
  }
}
void boot();
