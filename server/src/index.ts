import { app } from './app.js';
import { migrate } from './db/connection.js';

migrate();

const port = Number(process.env.PORT ?? 4100);
app.listen(port, () => console.log(`PhysioFlow server on http://localhost:${port}`));
