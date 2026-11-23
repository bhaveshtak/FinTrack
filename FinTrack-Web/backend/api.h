
#ifndef API_H
#define API_H

void handle_api_request(
    const char *method,
    const char *path,
    const char *body,
    char *response,
    int response_size,
    int *status_code
);

#endif
