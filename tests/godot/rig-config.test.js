import { describe, expect, it } from 'vitest';
import { readRigConfig } from '../../public/godot/rig-config.js';

const configFor = (screens) => ({
  SCREEN_WIDTH: 1080,
  SCREEN_HEIGHT: 1920,
  WORLD_WIDTH: 1080 * screens,
  WORLD_HEIGHT: 1920
});

describe('Godot rig config', () => {
  it.each([1, 3, 5])('selects the last slice of a %i-screen rig', (screens) => {
    expect(readRigConfig(configFor(screens), String(screens))).toEqual({
      screenId: screens,
      screens,
      screenWidth: 1080,
      screenHeight: 1920,
      worldWidth: 1080 * screens,
      worldHeight: 1920
    });
  });

  it('defaults to the first screen only when the parameter is omitted', () => {
    expect(readRigConfig(configFor(5), null).screenId).toBe(1);
  });

  it.each(['', '0', '-1', '6', '1.5', '2junk', '0x2', '1e0'])('rejects screen=%s', (screen) => {
    expect(() => readRigConfig(configFor(5), screen)).toThrow('Use ?screen=1 through ?screen=5.');
  });

  it.each([
    { SCREEN_WIDTH: 0 },
    { WORLD_WIDTH: 5401 },
    { WORLD_HEIGHT: 3840 },
    { SCREEN_HEIGHT: Infinity }
  ])('rejects inconsistent server geometry %o', (overrides) => {
    expect(() => readRigConfig({ ...configFor(5), ...overrides }, '1')).toThrow(
      'Server config must describe a horizontal row'
    );
  });
});
