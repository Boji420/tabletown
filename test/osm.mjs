import { overpassQuery } from '../src/data.js'; process.stdout.write(overpassQuery(+process.argv[2], +process.argv[3]));
