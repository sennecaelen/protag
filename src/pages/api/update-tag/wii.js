import { nc } from '@/lib/routing';
import rateLimit from '@/lib/rate-limit';
import ENV from '@/lib/constants/environmentVariables';
import HTTP_CODE from '@/lib/constants/httpStatusCodes';
import { isBlank } from '@/lib/utils/utils';
import {
  getWiiGameName,
  isAlreadyAdded,
  resolveWiiGameId,
  updateRiiTag,
} from '@/lib/utils/riitagUtils';
import CONSOLE from '@/lib/constants/console';
import logger from '@/lib/logger';
import { tellProtaRPC } from '@/lib/utils/protarpc';
import { makeBanner } from '@/lib/riitag/banner';
import { getUserByRandKey } from '@/lib/utils/databaseUtils';

const limiter = rateLimit({
  interval: ENV.IS_DEV ? 1 : 60_000, // 60 Seconds
  uniqueTokenPerInterval: 500, // Max 500 users per second
});

/* Endpoint example:
 * /wii?key=dev&game=RSBP01
 * From a Wii, after playing (seconds since the start): /wii?key=dev&game=RSBP01&started=1800
 */
async function addWiiGame(request, response) {
  const { key, started } = request.query;
  let { game } = request.query;

  if (
    isBlank(key) ||
    isBlank(game) ||
    !/^[\da-z]{4,6}$/i.test(game) ||
    (started !== undefined && !/^\d{1,9}$/.test(started))
  ) {
    return response
      .status(HTTP_CODE.BAD_REQUEST)
      .json({ error: 'Invalid data' });
  }

  try {
    await limiter.check(response, 3, key);
  } catch {
    return response
      .status(HTTP_CODE.TOO_MANY_REQUESTS)
      .json({ error: 'Rate limit exceeded' });
  }

  const user = await getUserByRandKey(key);

  if (!user) {
    return response.status(HTTP_CODE.UNAUTHORIZED).send({
      error: 'Invalid key.',
    });
  }

  game = await resolveWiiGameId(game);
  const gameName = await getWiiGameName(game);
  logger.info({ game, gameName }, 'Wii update request');

  // With "started" the player has just finished. Don't let the Wii wait for this.
  tellProtaRPC(user, game, gameName, started === undefined);

  try {
    if (
      started !== undefined &&
      (await isAlreadyAdded(user, game, CONSOLE.WII, Number(started)))
    ) {
      return response.status(HTTP_CODE.OK).send();
    }

    const updatedUser = await updateRiiTag(user, game, gameName, CONSOLE.WII);
    makeBanner(updatedUser);
  } catch (error) {
    logger.error(error);
    return response
      .status(HTTP_CODE.INTERNAL_SERVER_ERROR)
      .json({ error: 'Error updating Protag' });
  }

  return response.status(HTTP_CODE.OK).send();
}

const handler = nc().get(addWiiGame);

export default handler;
