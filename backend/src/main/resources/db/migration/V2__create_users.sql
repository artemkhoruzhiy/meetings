CREATE TABLE users (
    id            UUID PRIMARY KEY,
    login         VARCHAR(50)  NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    created_at    TIMESTAMP WITH TIME ZONE NOT NULL,
    CONSTRAINT users_login_unique UNIQUE (login)
);
