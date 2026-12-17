// Test settings. Fake values only; the database is a throwaway test database.
process.env.NODE_ENV = "test";
process.env.TOKEN_SECRET ||= "test-secret";
process.env.LETTERS_AGENT_TOKEN ||= "test-agent-token";
process.env.DBHOST ||= "localhost";
process.env.DBPORT ||= "5433";
process.env.DBUSER ||= "postgres";
process.env.DBPASS ||= "postgres";
process.env.DBNAME ||= "letters_test";
