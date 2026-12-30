import {useEffect, useRef, type MutableRefObject, type RefObject} from 'react';

/** Actions that can be triggered by the user via keyboard or connected gamepad. */
export type InputAction =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'confirm'
  | 'cancel'
  | 'tap'
  | 'sprint'
  | 'controlSprint'
  | 'chipMod'
  | 'pass'
  | 'lob'
  | 'shot'
  | 'interact'
  | 'kick'
  | 'resetBall';

/** Represents the state of the pointer (mouse/touch). */
export interface PointerState {
  /** Pointer position in NDC (-1..1) for raycasting. */
  nx: number;
  ny: number;
  /** Pointer position in client pixels (relative to container). */
  clientX: number;
  clientY: number;
  down: boolean;
}

/** Snapshot of the input state at a given frame. */
export interface InputSnapshot {
  actions: Record<InputAction, boolean>;
  pointer: PointerState;
  /** Normalized analog movement vector (-1..1 on x and y; +y is down/backward). */
  analogMove?: {x: number; y: number};
  /** Analog trigger strength (0..1) from RT / Shift. */
  sprintTrigger?: number;
  /** True when a standard plug-in gamepad is currently connected. */
  gamepadConnected?: boolean;
  /** Human-readable controller label if available. */
  gamepadName?: string;
}

const ACTION_CODES = new Map<string, InputAction>([
  ['ArrowLeft', 'left'],
  ['ArrowRight', 'right'],
  ['ArrowUp', 'up'],
  ['ArrowDown', 'down'],
  ['KeyA', 'left'],
  ['KeyD', 'right'],
  ['KeyW', 'up'],
  ['KeyS', 'down'],
  ['Enter', 'confirm'],
  ['Space', 'shot'],
  ['KeyK', 'shot'],
  ['KeyJ', 'pass'],
  ['KeyF', 'pass'],
  ['KeyL', 'lob'],
  ['KeyX', 'lob'],
  ['KeyC', 'controlSprint'],
  ['KeyQ', 'chipMod'],
  ['KeyE', 'interact'],
  ['KeyR', 'resetBall'],
  ['ShiftLeft', 'sprint'],
  ['ShiftRight', 'sprint'],
  ['Escape', 'cancel'],
]);

const ACTION_KEYS = new Map<string, InputAction>([
  ['arrowleft', 'left'],
  ['arrowright', 'right'],
  ['arrowup', 'up'],
  ['arrowdown', 'down'],
  ['a', 'left'],
  ['d', 'right'],
  ['w', 'up'],
  ['s', 'down'],
  ['enter', 'confirm'],
  [' ', 'shot'],
  ['k', 'shot'],
  ['j', 'pass'],
  ['f', 'pass'],
  ['l', 'lob'],
  ['x', 'lob'],
  ['c', 'controlSprint'],
  ['q', 'chipMod'],
  ['e', 'interact'],
  ['r', 'resetBall'],
  ['shift', 'sprint'],
  ['escape', 'cancel'],
]);

const SCROLL_KEYS = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  ' ',
]);

const SCROLL_CODES = new Set([
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Space',
]);

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

function isVisibleElement(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return false;
  const style = window.getComputedStyle(el);
  return (
    style.visibility !== 'hidden' &&
    style.display !== 'none' &&
    !el.closest('[inert]')
  );
}

function shouldPreventScroll(event: KeyboardEvent): boolean {
  if (!SCROLL_KEYS.has(event.key) && !SCROLL_CODES.has(event.code)) {
    return false;
  }
  const active = document.activeElement;
  const isUiControlFocused =
    active instanceof HTMLElement &&
    active.matches(
      'button:not([disabled]), [data-tv-focusable], input, select, textarea',
    );
  if (isUiControlFocused) return false;
  return !Array.from(
    document.querySelectorAll<HTMLElement>(
      '[data-overlay-container], [data-tv-scope]',
    ),
  ).some(isVisibleElement);
}

function resolveKeyboardAction(event: KeyboardEvent): {
  action: InputAction;
  keyId: string;
} | null {
  const codeAction = event.code ? ACTION_CODES.get(event.code) : undefined;
  if (codeAction) {
    return {action: codeAction, keyId: event.code};
  }
  const normalizedKey = event.key.toLowerCase();
  const keyAction = ACTION_KEYS.get(normalizedKey);
  if (!keyAction) return null;
  return {action: keyAction, keyId: normalizedKey};
}

function createEmptyActions(): Record<InputAction, boolean> {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    confirm: false,
    cancel: false,
    tap: false,
    sprint: false,
    controlSprint: false,
    chipMod: false,
    pass: false,
    lob: false,
    shot: false,
    interact: false,
    kick: false,
    resetBall: false,
  };
}

/** Creates a fresh, zeroed InputSnapshot for 3D games and mobile overlays. */
export function createInitialInputSnapshot(): InputSnapshot {
  return {
    actions: createEmptyActions(),
    pointer: {nx: 0, ny: 0, clientX: 0, clientY: 0, down: false},
    analogMove: {x: 0, y: 0},
    sprintTrigger: 0,
    gamepadConnected: false,
    gamepadName: '',
  };
}

/** Clean radial deadzone + exponential response curve for left analog stick. */
function applyStickDeadzone(rawX: number, rawY: number, deadZone = 0.14, expo = 1.35) {
  const mag = Math.hypot(rawX, rawY);
  if (mag <= deadZone) return {x: 0, y: 0};
  const scaled = Math.min(1, (mag - deadZone) / (1 - deadZone));
  const curved = Math.pow(scaled, expo);
  return {
    x: (rawX / mag) * curved,
    y: (rawY / mag) * curved,
  };
}

export interface GamepadSample {
  connected: boolean;
  name: string;
  moveX: number;
  moveY: number;
  lookX: number;
  lookY: number;
  dpadUp: boolean;
  dpadDown: boolean;
  dpadLeft: boolean;
  dpadRight: boolean;
  navUp: boolean;
  navDown: boolean;
  navLeft: boolean;
  navRight: boolean;
  sprintValue: number;
  sprint: boolean;
  controlSprint: boolean;
  chipMod: boolean;
  lb: boolean;
  rb: boolean;
  pass: boolean;
  lob: boolean;
  shot: boolean;
  interact: boolean;
  resetBall: boolean;
  pause: boolean;
  lsClick: boolean;
  rsClick: boolean;
}

const EMPTY_GAMEPAD_SAMPLE: GamepadSample = {
  connected: false,
  name: '',
  moveX: 0,
  moveY: 0,
  lookX: 0,
  lookY: 0,
  dpadUp: false,
  dpadDown: false,
  dpadLeft: false,
  dpadRight: false,
  navUp: false,
  navDown: false,
  navLeft: false,
  navRight: false,
  sprintValue: 0,
  sprint: false,
  controlSprint: false,
  chipMod: false,
  lb: false,
  rb: false,
  pass: false,
  lob: false,
  shot: false,
  interact: false,
  resetBall: false,
  pause: false,
  lsClick: false,
  rsClick: false,
};

/**
 * Safely polls the first connected standard Gamepad (W3C standard layout: Xbox / plug-in).
 * Mapping:
 *   LS (axes 0,1) + D-pad (12..15): Move player / Navigate menus
 *   RS (axes 2,3): Orbit free-roam camera (RS click: recenter)
 *   RT (btn 7): Sprint (analog trigger)
 *   RB (btn 5): Controlled sprint & Finesse modifier / Next Guide tab
 *   LB (btn 4): Chip shot modifier / Previous Guide tab
 *   A  (btn 0): Ground pass / Menu Confirm
 *   B  (btn 1): Standard shot / Volley / Header (hold to power) / Menu Back
 *   X  (btn 2): Lob pass / Cross / Result Retry
 *   Y  (btn 3): Start nearest drill / Open Drill Picker / Next Drill
 *   View/Back (btn 8): Reset ball
 *   Menu/Start (btn 9): Pause menu / Start game
 */
export function pollStandardGamepad(): GamepadSample {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return EMPTY_GAMEPAD_SAMPLE;
  }
  let pads: (Gamepad | null)[] = [];
  try {
    pads = navigator.getGamepads();
  } catch {
    return EMPTY_GAMEPAD_SAMPLE;
  }
  let pad: Gamepad | null = null;
  for (let i = 0; i < pads.length; i++) {
    if (pads[i] && pads[i]!.connected) {
      pad = pads[i];
      break;
    }
  }
  if (!pad) return EMPTY_GAMEPAD_SAMPLE;

  const btn = (idx: number) => {
    const b = pad!.buttons[idx];
    return Boolean(b && (b.pressed || b.value > 0.5));
  };
  const val = (idx: number) => pad!.buttons[idx]?.value ?? (btn(idx) ? 1 : 0);

  const stickRawX = pad.axes[0] ?? 0;
  const stickRawY = pad.axes[1] ?? 0;
  const dpadUp = btn(12);
  const dpadDown = btn(13);
  const dpadLeft = btn(14);
  const dpadRight = btn(15);

  let rawX = stickRawX;
  let rawY = stickRawY;
  // Support D-Pad as digital fallback when stick is neutral
  if (Math.hypot(rawX, rawY) < 0.14) {
    const dx = (dpadRight ? 1 : 0) - (dpadLeft ? 1 : 0);
    const dy = (dpadDown ? 1 : 0) - (dpadUp ? 1 : 0);
    if (dx !== 0 || dy !== 0) {
      rawX = dx;
      rawY = dy;
    }
  }
  const stick = applyStickDeadzone(rawX, rawY, 0.14, 1.35);
  const lookStick = applyStickDeadzone(pad.axes[2] ?? 0, pad.axes[3] ?? 0, 0.16, 1.25);
  const rtVal = val(7);
  const lb = btn(4);
  const rb = btn(5);

  return {
    connected: true,
    name: pad.id || 'Standard Controller',
    moveX: stick.x,
    moveY: stick.y,
    lookX: lookStick.x,
    lookY: lookStick.y,
    dpadUp,
    dpadDown,
    dpadLeft,
    dpadRight,
    navUp: dpadUp || stickRawY < -0.55,
    navDown: dpadDown || stickRawY > 0.55,
    navLeft: dpadLeft || stickRawX < -0.55,
    navRight: dpadRight || stickRawX > 0.55,
    sprintValue: rtVal,
    sprint: rtVal > 0.2 || btn(7),
    controlSprint: rb,
    chipMod: lb,
    lb,
    rb,
    pass: btn(0),
    shot: btn(1),
    lob: btn(2),
    interact: btn(3),
    resetBall: btn(8),
    pause: btn(9),
    lsClick: btn(10),
    rsClick: btn(11),
  };
}

function getPointerNDC(
  event: PointerEvent,
  container: HTMLElement,
): {nx: number; ny: number; clientX: number; clientY: number} {
  const rect = container.getBoundingClientRect();
  const width = rect.width || 1;
  const height = rect.height || 1;
  const clientX = event.clientX - rect.left;
  const clientY = event.clientY - rect.top;
  const nx = (clientX / width) * 2 - 1;
  const ny = -(clientY / height) * 2 + 1;
  return {nx, ny, clientX, clientY};
}

export function useInput(
  containerRef: RefObject<HTMLDivElement>,
  options: {
    enabled?: boolean;
    externalInputRef?: MutableRefObject<InputSnapshot>;
  } = {},
): MutableRefObject<InputSnapshot> {
  const {enabled = true, externalInputRef} = options;
  const internalInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());
  const inputRef = externalInputRef ?? internalInputRef;

  useEffect(() => {
    if (!enabled) {
      Object.assign(inputRef.current, createInitialInputSnapshot());
      return;
    }

    const activePointers = new Map<
      number,
      {nx: number; ny: number; clientX: number; clientY: number}
    >();

    const heldKeysByAction = new Map<InputAction, Set<string>>();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      const resolved = resolveKeyboardAction(event);
      if (!resolved) return;
      if (shouldPreventScroll(event)) {
        event.preventDefault();
      }
      let held = heldKeysByAction.get(resolved.action);
      if (!held) {
        held = new Set<string>();
        heldKeysByAction.set(resolved.action, held);
      }
      held.add(resolved.keyId);
      inputRef.current.actions[resolved.action] = true;
      if (resolved.action === 'shot') {
        inputRef.current.actions.kick = true;
        inputRef.current.actions.confirm = true;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const resolved = resolveKeyboardAction(event);
      if (!resolved) return;
      const held = heldKeysByAction.get(resolved.action);
      if (!held || !held.delete(resolved.keyId) || held.size > 0) return;
      inputRef.current.actions[resolved.action] = false;
      if (resolved.action === 'shot') {
        inputRef.current.actions.kick = false;
        inputRef.current.actions.confirm = false;
      }
    };

    const container = containerRef.current;
    const handlePointerDown = (event: PointerEvent) => {
      if (!container) return;
      const pos = getPointerNDC(event, container);
      activePointers.set(event.pointerId, pos);
      inputRef.current.pointer = {...pos, down: true};
      inputRef.current.actions.tap = true;
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (!container) return;
      const pos = getPointerNDC(event, container);
      if (activePointers.has(event.pointerId)) {
        activePointers.set(event.pointerId, pos);
      }
      inputRef.current.pointer = {...pos, down: activePointers.size > 0};
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (!container) return;
      activePointers.delete(event.pointerId);
      inputRef.current.actions.tap = false;
      if (activePointers.size > 0) {
        const latestPos = Array.from(activePointers.values()).pop();
        if (latestPos) {
          inputRef.current.pointer = {...latestPos, down: true};
        }
      } else {
        const pos = getPointerNDC(event, container);
        inputRef.current.pointer = {...pos, down: false};
      }
    };

    const handleBlur = () => {
      heldKeysByAction.clear();
      activePointers.clear();
      Object.assign(inputRef.current, createInitialInputSnapshot());
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        handleBlur();
      }
    };

    const handleGamepadConnected = (event: GamepadEvent) => {
      inputRef.current.gamepadConnected = true;
      inputRef.current.gamepadName = event.gamepad.id || 'Controller';
    };

    const handleGamepadDisconnected = () => {
      const sample = pollStandardGamepad();
      inputRef.current.gamepadConnected = sample.connected;
      inputRef.current.gamepadName = sample.name;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('gamepadconnected', handleGamepadConnected);
    window.addEventListener('gamepaddisconnected', handleGamepadDisconnected);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (container) {
      container.addEventListener('pointerdown', handlePointerDown);
      container.addEventListener('pointermove', handlePointerMove);
      container.addEventListener('pointerup', handlePointerUp);
      container.addEventListener('pointercancel', handlePointerUp);
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('gamepadconnected', handleGamepadConnected);
      window.removeEventListener('gamepaddisconnected', handleGamepadDisconnected);
      document.removeEventListener('visibilitychange', handleVisibilityChange);

      if (container) {
        container.removeEventListener('pointerdown', handlePointerDown);
        container.removeEventListener('pointermove', handlePointerMove);
        container.removeEventListener('pointerup', handlePointerUp);
        container.removeEventListener('pointercancel', handlePointerUp);
      }
    };
  }, [containerRef, enabled, inputRef]);

  return inputRef;
}
