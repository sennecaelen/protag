import path from 'node:path';
import ENV from '@/lib/constants/environmentVariables';
import CONSOLE from '@/lib/constants/console';
import COVER_TYPE from '@/lib/constants/coverType';
import logger from '@/lib/logger';
import { getCover, getGameRegion } from '@/lib/riitag/cover';

// Discord shows a square, so the disc fits best
async function getPicture(gameId) {
  try {
    const region = await getGameRegion(CONSOLE.WII, gameId);
    const file = await getCover(CONSOLE.WII, COVER_TYPE.DISC, gameId, region);
    // .../wii/disc/EN/RMCP01.png, the same as at GameTDB
    return `https://art.gametdb.com/${file
      .split(path.sep)
      .slice(-4)
      .join('/')}`;
  } catch {
    return null;
  }
}

// ProtaRPC shows on Discord what a player is doing now. It skips players it doesn't know.
export async function tellProtaRPC(user, game, name, playing) {
  if (!ENV.PROTARPC_URL || !ENV.PROTARPC_SECRET) {
    return;
  }

  try {
    const response = await fetch(new URL('/api/protag', ENV.PROTARPC_URL), {
      method: 'POST',
      headers: {
        'authorization': `Bearer ${ENV.PROTARPC_SECRET}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        discordId: user.username,
        game,
        name: name ?? game,
        image: playing ? await getPicture(game) : null,
        playing,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      logger.error({ status: response.status }, 'ProtaRPC refused a game');
    }
  } catch (error) {
    logger.error(error, 'ProtaRPC could not be reached');
  }
}
