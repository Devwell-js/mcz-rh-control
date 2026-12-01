import express from 'express';
import authRoutes from './auth.routes.js';
import usersRoutes from './users.routes.js';
import sectorsRoutes from './sectors.routes.js';
import employeesRoutes from './employees.routes.js';
import schedulesRoutes from './schedules.routes.js';
import hrRoutes from './hr.routes.js';
import systemRoutes from './system.routes.js';

const router = express.Router();

router.use(authRoutes);
router.use(usersRoutes);
router.use(sectorsRoutes);
router.use(employeesRoutes);
router.use(schedulesRoutes);
router.use(hrRoutes);
router.use(systemRoutes);

export default router;
