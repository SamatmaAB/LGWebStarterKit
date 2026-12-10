/**
 * Resolve a flat, horizontal rig from the settings served by Express.
 * @param {{SCREEN_WIDTH: number, SCREEN_HEIGHT: number, WORLD_WIDTH: number, WORLD_HEIGHT: number}} config
 * @param {string | null} screenParam
 */
export function readRigConfig(config, screenParam) {
  const {
    SCREEN_WIDTH: screenWidth,
    SCREEN_HEIGHT: screenHeight,
    WORLD_WIDTH: worldWidth,
    WORLD_HEIGHT: worldHeight
  } = config;

  const screens = worldWidth / screenWidth;
  if (
    ![screenWidth, screenHeight, worldWidth, worldHeight, screens].every(
      (value) => Number.isSafeInteger(value) && value > 0
    ) ||
    worldHeight !== screenHeight
  ) {
    throw new Error('Server config must describe a horizontal row of equal-sized screens.');
  }

  const screenId = screenParam === null ? 1 : Number(screenParam);
  if (
    (screenParam !== null && !/^\d+$/.test(screenParam)) ||
    !Number.isSafeInteger(screenId) ||
    screenId < 1 ||
    screenId > screens
  ) {
    throw new Error(`Use ?screen=1 through ?screen=${screens}.`);
  }

  return { screenId, screens, screenWidth, screenHeight, worldWidth, worldHeight };
}
