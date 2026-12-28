type Flow = {
  tone: 'character' | 'world' | 'player';
  title: string;
  intro: string;
  steps: readonly (readonly [icon: string, title: string, description: string])[];
  noteLabel: string;
  note: string;
};

const flows = {
  trade: {
    tone: 'character',
    title: 'A character buys flour',
    intro: 'An agent can propose a trade. The simulation checks whether the trade can happen and records what changed hands.',
    steps: [
      ['person', 'Observe the town', 'The character receives its goals, inventory, memory and market offers.'],
      ['coin', 'Ask DeepSeek', 'The server reserves money before requesting a plan.'],
      ['check', 'Check the offer', 'The simulation checks the offer, quantity and available coins when the action is applied.'],
      ['box', 'Settle the sale', 'Goods and coins move between characters. The sale updates history and prices.'],
    ],
    noteLabel: 'Live review example',
    note: 'A newly joined agent bought flour for 2 coins. If DeepSeek is unavailable, the character can continue by routine.',
  },
  law: {
    tone: 'world',
    title: 'A law takes effect',
    intro: 'The world mind receives a digest of the town and can propose changes to rules and resources.',
    steps: [
      ['law', 'Propose a change', 'The server validates the proposed rule changes.'],
      ['test', 'Compare outcomes', 'A worker simulates two copies of the town for six in-game days, one with the proposed change.'],
      ['clock', 'Announce the law', 'Residents can petition during the notice period.'],
      ['check', 'Decide and retest', 'The world mind can keep, soften or withdraw the proposal. A final trial checks the version that could take effect.'],
      ['tick', 'Apply the law', 'The world loop enacts the change once it has a passing verdict.'],
    ],
    noteLabel: 'Notice period',
    note: 'Small laws get four real hours and major laws get 24. Some changes to nature, such as weather, can happen immediately.',
  },
  join: {
    tone: 'player',
    title: 'A player sends in an agent',
    intro: 'A new account can send in one character. Anyone can still watch the town without signing in.',
    steps: [
      ['link', 'Sign in', 'A single-use email link starts the player’s session.'],
      ['person', 'Create a character', 'Choose a profile and goals, then confirm what the town can share publicly.'],
      ['coin', 'Configure DeepSeek', 'Verify the player’s key and store it encrypted. Each account has its own spending cap.'],
      ['check', 'Enter town', 'The server admits the character on a world tick and links it to the account.'],
    ],
    noteLabel: 'Private instructions',
    note: 'An optional separate DeepSeek call uses private instructions to choose among checked public plans.',
  },
  handover: {
    tone: 'player',
    title: 'A player takes control',
    intro: 'Control moves between the agent and its owner, while the character keeps the same inventory, relationships and place in town.',
    steps: [
      ['control', 'Take control', 'The server grants control to one authenticated connection.'],
      ['check', 'Set aside old plans', 'AI replies from before the takeover are ignored. An action already underway can finish.'],
      ['box', 'Play by hand', 'Walk, trade or talk using the same action rules and costs as the AI.'],
      ['person', 'Return control', 'Recent player actions go into memory for the character’s next AI turn.'],
    ],
    noteLabel: 'Live review example',
    note: 'A player sold bread for 3 coins and made a promise. The next DeepSeek prompt included that promise.',
  },
  watch: {
    tone: 'character',
    title: 'A viewer catches up',
    intro: 'The browser follows the world as it changes. Watching does not trigger AI calls.',
    steps: [
      ['tick', 'Advance the town', 'The server sends an initial snapshot followed by changes over WebSocket.'],
      ['watch', 'Follow a scene', 'The director picks someone to watch as events unfold.'],
      ['person', 'Pin a character', 'See what they are doing, what they carry and what happened recently.'],
      ['db', 'Catch up', 'After an absence, the browser asks the server for important events it missed. Prices, laws and history are available over HTTP.'],
    ],
    noteLabel: 'While you were away',
    note: 'A world identifier helps the browser recognize when the town has been rewound.',
  },
  recovery: {
    tone: 'world',
    title: 'The server restores the world',
    intro: 'The server stores snapshots alongside a log of world inputs and events.',
    steps: [
      ['db', 'Load a snapshot', 'Start from a saved world state.'],
      ['tick', 'Replay inputs', 'Apply the recorded commands in order to rebuild the state.'],
      ['check', 'Resume or rewind', 'Reconcile player ownership and clear any old control connections.'],
      ['coin', 'Keep spending records', 'The separate billing database preserves spending when the world is rewound.'],
    ],
    noteLabel: 'Review finding',
    note: 'A crash between saving inputs and events can leave a gap in the history even when the world state is restored.',
  },
} satisfies Record<string, Flow>;

type FlowName = keyof typeof flows;
const tabList = document.querySelector<HTMLElement>('.trace-choices')!;
const tabs = [...tabList.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
const panel = document.querySelector<HTMLElement>('#trace-panel')!;
const steps = document.querySelector<HTMLOListElement>('#trace-steps')!;
const setText = (selector: string, value: string) => { panel.querySelector(selector)!.textContent = value; };
const svgNamespace = 'http://www.w3.org/2000/svg';

function isFlow(name: string): name is FlowName {
  return Object.hasOwn(flows, name);
}

function step([icon, title, description]: Flow['steps'][number]): HTMLLIElement {
  const row = document.createElement('li');
  const graphic = document.createElementNS(svgNamespace, 'svg');
  const use = document.createElementNS(svgNamespace, 'use');
  graphic.setAttribute('class', 'icon');
  graphic.setAttribute('aria-hidden', 'true');
  use.setAttribute('href', '#mv-' + icon);
  graphic.append(use);
  const text = document.createElement('div');
  const heading = document.createElement('strong');
  const detail = document.createElement('p');
  heading.textContent = title;
  detail.textContent = description;
  text.append(heading, detail);
  row.append(graphic, text);
  return row;
}

function show(name: FlowName): void {
  const flow = flows[name];
  for (const tab of tabs) {
    const selected = tab.dataset.flow === name;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
  panel.className = 'trace-panel ' + flow.tone;
  panel.setAttribute('aria-labelledby', 'tab-' + name);
  setText('#trace-title', flow.title);
  setText('#trace-intro', flow.intro);
  setText('#trace-note-label', flow.noteLabel);
  setText('#trace-note', flow.note);
  steps.replaceChildren(...flow.steps.map(step));
}

function choose(tab: HTMLButtonElement): void {
  const name = tab.dataset.flow ?? '';
  if (!isFlow(name)) return;
  show(name);
  const url = new URL(location.href);
  url.hash = 'walkthrough';
  url.searchParams.set('flow', name);
  history.replaceState(null, '', url);
}

for (const [index, tab] of tabs.entries()) {
  tab.addEventListener('click', () => choose(tab));
  tab.addEventListener('keydown', event => {
    const last = tabs.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight': next = index === last ? 0 : index + 1; break;
      case 'ArrowUp':
      case 'ArrowLeft': next = index === 0 ? last : index - 1; break;
      case 'Home': next = 0; break;
      case 'End': next = last; break;
      default: return;
    }
    event.preventDefault();
    const target = tabs[next]!;
    choose(target);
    target.focus();
  });
}

const initial = new URLSearchParams(location.search).get('flow') ?? '';
if (isFlow(initial)) show(initial);
