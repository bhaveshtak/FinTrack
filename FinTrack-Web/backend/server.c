
#define _CRT_SECURE_NO_WARNINGS

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <winsock2.h>
#include <ws2tcpip.h>

#include "api.h"
#include "../../fintrack.h"

#pragma comment(lib, "Ws2_32.lib")

#define PORT 8080
#define BUFFER_SIZE 65536

static const char *content_type(const char *path) {
    const char *ext = strrchr(path, '.');

    if (!ext) return "application/octet-stream";

    if (strcmp(ext, ".html") == 0)
        return "text/html; charset=utf-8";

    if (strcmp(ext, ".css") == 0)
        return "text/css; charset=utf-8";

    if (strcmp(ext, ".js") == 0)
        return "application/javascript; charset=utf-8";

    if (strcmp(ext, ".json") == 0)
        return "application/json; charset=utf-8";

    return "application/octet-stream";
}

static void send_all(SOCKET client, const char *data, int length) {
    int sent = 0;

    while (sent < length) {
        int n = send(client, data + sent, length - sent, 0);

        if (n <= 0) return;

        sent += n;
    }
}

static void send_response(
    SOCKET client,
    int status,
    const char *type,
    const char *body
) {
    const char *status_text =
        status == 200 ? "OK" :
        status == 201 ? "Created" :
        status == 400 ? "Bad Request" :
        status == 404 ? "Not Found" :
        status == 500 ? "Internal Server Error" :
        "Error";

    char header[1024];

    int body_length = (int)strlen(body);

    int header_length = snprintf(
        header,
        sizeof(header),

        "HTTP/1.1 %d %s\r\n"
        "Content-Type: %s\r\n"
        "Content-Length: %d\r\n"
        "Access-Control-Allow-Origin: *\r\n"
        "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n"
        "Access-Control-Allow-Headers: Content-Type, Authorization, apikey\r\n"
        "Connection: close\r\n\r\n",

        status,
        status_text,
        type,
        body_length
    );

    send_all(client, header, header_length);
    send_all(client, body, body_length);
}

/* CSV export */
static void serve_csv_export(SOCKET client) {
    const char *filename = "FinTrack_Transactions.csv";

    exportCSV();

    FILE *fp = fopen(filename, "rb");

    if (!fp) {
        send_response(
            client,
            500,
            "text/plain",
            "Unable to create CSV export file."
        );
        return;
    }

    fseek(fp, 0, SEEK_END);

    long file_size = ftell(fp);

    rewind(fp);

    if (file_size < 0 || file_size > 1024 * 1024) {
        fclose(fp);

        send_response(
            client,
            500,
            "text/plain",
            "CSV file is too large."
        );

        return;
    }

    char *data = (char *)malloc((size_t)file_size);

    if (!data && file_size > 0) {
        fclose(fp);

        send_response(
            client,
            500,
            "text/plain",
            "Memory error."
        );

        return;
    }

    size_t bytes_read = fread(
        data,
        1,
        (size_t)file_size,
        fp
    );

    fclose(fp);

    if (bytes_read != (size_t)file_size) {
        free(data);

        send_response(
            client,
            500,
            "text/plain",
            "Unable to read CSV file."
        );

        return;
    }

    char header[1024];

    int header_length = snprintf(
        header,
        sizeof(header),

        "HTTP/1.1 200 OK\r\n"
        "Content-Type: text/csv; charset=utf-8\r\n"
        "Content-Length: %ld\r\n"
        "Content-Disposition: attachment; filename=\"FinTrack_Transactions.csv\"\r\n"
        "Connection: close\r\n\r\n",

        file_size
    );

    send_all(client, header, header_length);

    if (file_size > 0) {
        send_all(client, data, (int)bytes_read);
    }

    free(data);
}

/* Serve frontend files */
static void serve_frontend(SOCKET client, const char *url) {

    char path[512];

    if (strcmp(url, "/") == 0) {

        snprintf(
            path,
            sizeof(path),
            "FinTrack-Web/frontend/index.html"
        );

    }
    else if (strcmp(url, "/style.css") == 0) {

        snprintf(
            path,
            sizeof(path),
            "FinTrack-Web/frontend/style.css"
        );

    }
    else if (strcmp(url, "/script.js") == 0) {

        snprintf(
            path,
            sizeof(path),
            "FinTrack-Web/frontend/script.js"
        );

    }
    else if (strcmp(url, "/supabase-config.js") == 0) {

        snprintf(
            path,
            sizeof(path),
            "FinTrack-Web/frontend/supabase-config.js"
        );

    }
    else {

        send_response(
            client,
            404,
            "text/plain",
            "Page not found"
        );

        return;
    }

    FILE *fp = fopen(path, "rb");

    if (!fp) {

        send_response(
            client,
            404,
            "text/plain",
            "Frontend file not found. Check your project folders."
        );

        return;
    }

    fseek(fp, 0, SEEK_END);

    long file_size = ftell(fp);

    rewind(fp);

    if (file_size < 0 || file_size > BUFFER_SIZE - 1) {

        fclose(fp);

        send_response(
            client,
            500,
            "text/plain",
            "File too large"
        );

        return;
    }

    char *data = (char *)malloc((size_t)file_size + 1);

    if (!data) {

        fclose(fp);

        send_response(
            client,
            500,
            "text/plain",
            "Memory error"
        );

        return;
    }

    size_t read_size = fread(
        data,
        1,
        (size_t)file_size,
        fp
    );

    fclose(fp);

    data[read_size] = '\0';

    send_response(
        client,
        200,
        content_type(path),
        data
    );

    free(data);
}

/* Handle browser request */
static void handle_client(SOCKET client) {

    char request[BUFFER_SIZE];
    char response[BUFFER_SIZE];

    int received = 0;
    int content_length = 0;
    int header_end = -1;

    memset(request, 0, sizeof(request));

    while (received < BUFFER_SIZE - 1) {

        int n = recv(
            client,
            request + received,
            BUFFER_SIZE - 1 - received,
            0
        );

        if (n <= 0) return;

        received += n;

        request[received] = '\0';

        char *end = strstr(request, "\r\n\r\n");

        if (end) {

            header_end = (int)(end - request) + 4;

            char *cl = strstr(request, "Content-Length:");

            if (cl && cl < end) {
                content_length = atoi(cl + 15);
            }

            if (content_length < 0 ||
                content_length > BUFFER_SIZE - header_end) {

                send_response(
                    client,
                    400,
                    "text/plain",
                    "Invalid request size"
                );

                return;
            }

            if (received >= header_end + content_length) {
                break;
            }
        }
    }

    if (header_end < 0) {

        send_response(
            client,
            400,
            "text/plain",
            "Bad request"
        );

        return;
    }

    char method[16] = "";
    char url[256] = "";

    sscanf(request, "%15s %255s", method, url);

    /* Remove query string from URL */
    char *query = strchr(url, '?');

    if (query) {
        *query = '\0';
    }

    if (strcmp(method, "OPTIONS") == 0) {

        send_response(
            client,
            200,
            "text/plain",
            ""
        );

        return;
    }

    /* CSV download */
    if (strcmp(method, "GET") == 0 &&
        strcmp(url, "/api/export.csv") == 0) {

        serve_csv_export(client);

        return;
    }

    char *body = request + header_end;

    /* API routes */
    if (strncmp(url, "/api/", 5) == 0) {

        int status = 200;

        memset(response, 0, sizeof(response));

        handle_api_request(
            method,
            url,
            body,
            response,
            sizeof(response),
            &status
        );

        send_response(
            client,
            status,
            "application/json",
            response
        );

    }
    else {

        serve_frontend(client, url);

    }
}

/* Main server */
int main(void) {

    WSADATA wsa;

    SOCKET server_socket;
    SOCKET client_socket;

    struct sockaddr_in server_address;

    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {

        printf("Winsock initialization failed.\n");

        return 1;
    }

    server_socket = socket(
        AF_INET,
        SOCK_STREAM,
        0
    );

    if (server_socket == INVALID_SOCKET) {

        printf("Could not create server socket.\n");

        WSACleanup();

        return 1;
    }

    int reuse = 1;

    setsockopt(
        server_socket,
        SOL_SOCKET,
        SO_REUSEADDR,
        (const char *)&reuse,
        sizeof(reuse)
    );

    memset(
        &server_address,
        0,
        sizeof(server_address)
    );

    server_address.sin_family = AF_INET;

    server_address.sin_addr.s_addr = INADDR_ANY;

    server_address.sin_port = htons(PORT);

    if (bind(
        server_socket,
        (struct sockaddr *)&server_address,
        sizeof(server_address)
    ) == SOCKET_ERROR) {

        printf("Port %d is unavailable.\n", PORT);

        closesocket(server_socket);

        WSACleanup();

        return 1;
    }

    if (listen(server_socket, 10) == SOCKET_ERROR) {

        printf("Server could not start listening.\n");

        closesocket(server_socket);

        WSACleanup();

        return 1;
    }

    loadData();

    printf("\n====================================\n");
    printf("       FINTRACK WEB SERVER\n");
    printf("====================================\n");

    printf("Website: http://localhost:%d\n", PORT);

    printf(
        "Supabase Config: http://localhost:%d/supabase-config.js\n",
        PORT
    );

    printf(
        "CSV Export: http://localhost:%d/api/export.csv\n",
        PORT
    );

    printf("Press Ctrl+C to stop the server.\n\n");

    while (1) {

        client_socket = accept(
            server_socket,
            NULL,
            NULL
        );

        if (client_socket != INVALID_SOCKET) {

            handle_client(client_socket);

            closesocket(client_socket);

        }
    }

    closesocket(server_socket);

    WSACleanup();

    return 0;
}
