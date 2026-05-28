import { Router } from 'express'
import { userAuthMiddleware } from '../../middlewares/userAuth.js'
import sessionRouter from './session.js'
import marketRouter from './market.js'
import assetsRouter from './assets.js'
import mintRouter from './mint.js'
import offersRouter from './offers.js'
import swapRouter from './swap.js'
import starsRouter from './stars.js'
import giftsRouter from './gifts.js'
import telegramGiftsRouter from './telegramGifts.js'
import profileRouter from './profile.js'

const router = Router()

router.use(userAuthMiddleware)

router.use('/session', sessionRouter)
router.use('/market', marketRouter)
router.use('/assets', assetsRouter)
router.use('/mint', mintRouter)
router.use('/offers', offersRouter)
router.use('/swap', swapRouter)
router.use('/stars', starsRouter)
router.use('/gift-listings', giftsRouter)
router.use('/telegram-gifts', telegramGiftsRouter)

// Profile, home, and platform-settings are also /api/user/* paths
router.use('/', profileRouter)

export default router
