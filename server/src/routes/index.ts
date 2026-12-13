import { Router } from 'express'
import { activityRouter } from './activity.routes.js'
import { businessRouter } from './business.routes.js'
import { customerRouter } from './customer.routes.js'
import { healthRouter } from './health.routes.js'
import { invoiceRouter } from './invoice.routes.js'
import { paymentPromiseRouter } from './payment-promise.routes.js'
import { paymentRouter } from './payment.routes.js'
import { publicInvoiceRouter } from './public-invoice.routes.js'
import { reminderRouter } from './reminder.routes.js'

export const apiRouter = Router()

apiRouter.use(healthRouter)
apiRouter.use('/public/invoices', publicInvoiceRouter)
apiRouter.use('/businesses', businessRouter)
apiRouter.use('/customers', customerRouter)
apiRouter.use('/invoices', invoiceRouter)
apiRouter.use('/reminders', reminderRouter)
apiRouter.use('/payments', paymentRouter)
apiRouter.use('/payment-promises', paymentPromiseRouter)
apiRouter.use('/activities', activityRouter)
