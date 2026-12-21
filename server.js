const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');
const { Server } = require('socket.io');
const { PrismaClient } = require('@prisma/client');

const dev = process.env.NODE_ENV !== 'production';
const hostname = '0.0.0.0';
const port = parseInt(process.env.PORT || '3000', 10);

const allowedOrigins = (process.env.ALLOWED_ORIGINS || `http://localhost:${port},http://127.0.0.1:${port}`)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();
const prisma = new PrismaClient();

// Project presence map: projectId -> Map<socketId, { userId, name, designation, role }>
const projectPresence = new Map();

function parseCookies(cookieHeader) {
  const list = {};
  if (!cookieHeader) return list;
  cookieHeader.split(';').forEach((cookie) => {
    const [rawName, ...rest] = cookie.split('=');
    const name = rawName?.trim();
    if (!name) return;
    const value = rest.join('=').trim();
    try {
      list[name] = decodeURIComponent(value);
    } catch {
      list[name] = value;
    }
  });
  return list;
}

function broadcastPresence(io, projectId) {
  const roomName = `project:${projectId}`;
  const viewers = projectPresence.get(projectId);
  if (!viewers) return;
  const uniqueViewers = Array.from(
    new Map(Array.from(viewers.values()).map((v) => [v.userId, v])).values()
  );
  io.to(roomName).emit('presence:update', { projectId, viewers: uniqueViewers });
}

app.prepare().then(() => {
  const httpServer = createServer(async (req, res) => {
    try {
      const parsedUrl = parse(req.url, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'error', msg: 'Request handling error', error: err?.message }));
      res.statusCode = 500;
      res.end('Internal server error');
    }
  });

  const io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS policy'), false);
      },
      methods: ['GET', 'POST'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
  });

  // Attach global.io for Next.js API routes to dispatch real-time events
  global.io = io;

  // Socket Authentication Middleware
  io.use(async (socket, nextMiddleware) => {
    try {
      const cookieHeader = socket.handshake.headers.cookie;
      const cookies = parseCookies(cookieHeader);
      const token = cookies['__Host-thittam_session'] || cookies['thittam_session'];

      if (!token) {
        return nextMiddleware(new Error('Authentication token required'));
      }

      const session = await prisma.session.findUnique({
        where: { sessionToken: token },
        include: {
          user: {
            include: {
              department: true,
              team: true,
            },
          },
        },
      });

      const now = new Date();
      if (
        !session ||
        session.expiresAt < now ||
        !session.user ||
        !session.user.isActive ||
        (session.user.lockoutUntil && session.user.lockoutUntil > now)
      ) {
        return nextMiddleware(new Error('Invalid or expired session'));
      }

      socket.data.user = {
        id: session.user.id,
        name: session.user.name,
        designation: session.user.designation,
        role: session.user.role,
        departmentId: session.user.departmentId,
        teamId: session.user.teamId,
      };
      nextMiddleware();
    } catch (err) {
      console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'error', msg: 'Socket auth error', error: err?.message }));
      nextMiddleware(new Error('Authentication failed'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    if (!user) return;

    socket.join(`user:${user.id}`);
    if (user.departmentId) {
      socket.join(`dept:${user.departmentId}`);
    }
    if (user.teamId) {
      socket.join(`team:${user.teamId}`);
    }
    if (user.role === 'ADMIN') {
      socket.join('admin');
    }

    // Dynamic Project Room Join with Strict Role-Aware Access Control
    socket.on('join:project', async (projectId) => {
      try {
        if (!projectId || typeof projectId !== 'string') return;

        let allowed = false;
        if (user.role === 'ADMIN' || user.role === 'VIEWER') {
          allowed = true;
        } else if (user.role === 'CONTRACTOR') {
          // Contractors only receive updates for projects containing their assigned tasks
          const assignedTask = await prisma.task.findFirst({
            where: { projectId, assigneeId: user.id },
            select: { id: true },
          });
          allowed = Boolean(assignedTask);
        } else if (user.role === 'CLIENT') {
          // Clients only access projects with explicit membership grant
          const member = await prisma.projectMember.findUnique({
            where: { projectId_userId: { projectId, userId: user.id } },
            select: { id: true },
          });
          allowed = Boolean(member);
        } else if (user.role === 'HOD' || user.role === 'TEAM_LEAD') {
          const project = await prisma.project.findFirst({
            where: {
              id: projectId,
              OR: [
                { departmentId: user.departmentId || '__none__' },
                { createdById: user.id },
                { pointOfContactId: user.id },
                { members: { some: { userId: user.id } } },
              ],
            },
            select: { id: true },
          });
          allowed = Boolean(project);
        } else {
          // EMPLOYEE, INTERN, HR
          const project = await prisma.project.findFirst({
            where: {
              id: projectId,
              OR: [
                { createdById: user.id },
                { pointOfContactId: user.id },
                { members: { some: { userId: user.id } } },
              ],
            },
            select: { id: true },
          });
          allowed = Boolean(project);
        }

        if (!allowed) {
          socket.emit('error', { message: 'Unauthorized project access' });
          return;
        }

        socket.join(`project:${projectId}`);

        if (!projectPresence.has(projectId)) {
          projectPresence.set(projectId, new Map());
        }
        projectPresence.get(projectId).set(socket.id, {
          userId: user.id,
          name: user.name,
          designation: user.designation,
          role: user.role,
        });

        broadcastPresence(io, projectId);
      } catch (err) {
        console.error(JSON.stringify({ ts: new Date().toISOString(), level: 'error', msg: 'join:project error', error: err?.message }));
      }
    });

    socket.on('leave:project', (projectId) => {
      if (!projectId || typeof projectId !== 'string') return;
      socket.leave(`project:${projectId}`);
      if (projectPresence.has(projectId)) {
        projectPresence.get(projectId).delete(socket.id);
        broadcastPresence(io, projectId);
      }
    });

    socket.on('disconnect', () => {
      projectPresence.forEach((viewers, projectId) => {
        if (viewers.has(socket.id)) {
          viewers.delete(socket.id);
          broadcastPresence(io, projectId);
          if (viewers.size === 0) {
            projectPresence.delete(projectId);
          }
        }
      });
    });
  });

  // Graceful shutdown for containers / Kubernetes
  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', msg: `Received ${signal}, shutting down gracefully` }));
    try {
      io.close();
      httpServer.close(async () => {
        await prisma.$disconnect().catch(() => {});
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref();
    } catch {
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  httpServer.listen(port, (err) => {
    if (err) throw err;
    console.log(JSON.stringify({
      ts: new Date().toISOString(),
      level: 'info',
      msg: `Thittam ready on http://${hostname}:${port} (Node + WebSocket Server)`,
      allowedOriginsCount: allowedOrigins.length,
    }));
  });
});
