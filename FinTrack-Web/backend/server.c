
#define _CRT_SECURE_NO_WARNINGS
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0600
#endif

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>

#ifndef IPV6_V6ONLY
#define IPV6_V6ONLY 27
#endif

#include "api.h"
#include "../../fintrack.h"

#ifdef _MSC_VER
#pragma comment(lib, "Ws2_32.lib")
#endif

static CRITICAL_SECTION api_lock;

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

    if (strcmp(ext, ".zip") == 0)
        return "application/zip";

    if (strcmp(ext, ".png") == 0)
        return "image/png";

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

static void send_response_len(
    SOCKET client,
    int status,
    const char *type,
    const char *body,
    int body_length
) {
    const char *status_text =
        status == 200 ? "OK" :
        status == 201 ? "Created" :
        status == 400 ? "Bad Request" :
        status == 404 ? "Not Found" :
        status == 500 ? "Internal Server Error" :
        "Error";

    char header[1024];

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
    if (body_length > 0) {
        send_all(client, body, body_length);
    }
}

static void send_response(
    SOCKET client,
    int status,
    const char *type,
    const char *body
) {
    send_response_len(client, status, type, body, (int)strlen(body));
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

    const char *filename = NULL;

    if (strcmp(url, "/") == 0) {
        filename = "index.html";
    }
    else if (strcmp(url, "/style.css") == 0) {
        filename = "style.css";
    }
    else if (strcmp(url, "/script.js") == 0) {
        filename = "script.js";
    }
    else if (strcmp(url, "/supabase-config.js") == 0) {
        filename = "supabase-config.js";
    }
    else if (strcmp(url, "/FinTrack.exe") == 0) {
        filename = "FinTrack.exe";
    }
    else if (strcmp(url, "/FinTrack-Windows.zip") == 0) {
        filename = "FinTrack-Windows.zip";
    }
    else if (strcmp(url, "/manifest.json") == 0) {
        filename = "manifest.json";
    }
    else if (strcmp(url, "/sw.js") == 0) {
        filename = "sw.js";
    }
    else if (strcmp(url, "/icons/icon-192.png") == 0) {
        filename = "icons/icon-192.png";
    }
    else if (strcmp(url, "/icons/icon-512.png") == 0) {
        filename = "icons/icon-512.png";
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

    char path[512];
    snprintf(path, sizeof(path), "FinTrack-Web/frontend/%s", filename);
    FILE *fp = fopen(path, "rb");

    if (!fp) {
        snprintf(path, sizeof(path), "frontend/%s", filename);
        fp = fopen(path, "rb");
    }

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

    if (file_size < 0 || file_size > 1024 * 1024) {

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

    send_response_len(
        client,
        200,
        content_type(path),
        data,
        (int)read_size
    );

    free(data);
}

/* Handle browser request */
static void handle_client(SOCKET client) {

    DWORD timeout_ms = 5000;
    setsockopt(client, SOL_SOCKET, SO_RCVTIMEO, (const char *)&timeout_ms, sizeof(timeout_ms));
    setsockopt(client, SOL_SOCKET, SO_SNDTIMEO, (const char *)&timeout_ms, sizeof(timeout_ms));

    char *request = (char *)malloc(BUFFER_SIZE);
    char *response = (char *)malloc(BUFFER_SIZE);

    if (!request || !response) {
        free(request);
        free(response);
        return;
    }

    int received = 0;
    int content_length = 0;
    int header_end = -1;

    memset(request, 0, BUFFER_SIZE);

    while (received < BUFFER_SIZE - 1) {

        int n = recv(
            client,
            request + received,
            BUFFER_SIZE - 1 - received,
            0
        );

        if (n <= 0) {
            free(request);
            free(response);
            return;
        }

        received += n;

        request[received] = '\0';

        char *end = strstr(request, "\r\n\r\n");

        if (end) {

            header_end = (int)(end - request) + 4;

            char *cl = strstr(request, "Content-Length:");
            if (!cl) {
                cl = strstr(request, "content-length:");
            }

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

                free(request);
                free(response);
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

        free(request);
        free(response);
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

        free(request);
        free(response);
        return;
    }

    /* CSV download */
    if (strcmp(method, "GET") == 0 &&
        strcmp(url, "/api/export.csv") == 0) {

        EnterCriticalSection(&api_lock);
        serve_csv_export(client);
        LeaveCriticalSection(&api_lock);

        free(request);
        free(response);
        return;
    }

    char *body = request + header_end;

    /* API routes */
    if (strncmp(url, "/api/", 5) == 0) {

        int status = 200;

        memset(response, 0, BUFFER_SIZE);

        EnterCriticalSection(&api_lock);
        handle_api_request(
            method,
            url,
            body,
            response,
            BUFFER_SIZE,
            &status
        );
        LeaveCriticalSection(&api_lock);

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

    free(request);
    free(response);
}

static DWORD WINAPI client_thread(LPVOID param) {
    SOCKET client_socket = (SOCKET)(uintptr_t)param;
    handle_client(client_socket);
    closesocket(client_socket);
    return 0;
}

/* Main server */
int main(void) {

    WSADATA wsa;

    SOCKET server_socket = INVALID_SOCKET;
    SOCKET client_socket;

    if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {

        printf("Winsock initialization failed.\n");

        return 1;
    }

    int reuse = 1;
    int bound = 0;

    /* Try dual-stack IPv6 first so both http://localhost and http://127.0.0.1 work */
    server_socket = socket(AF_INET6, SOCK_STREAM, 0);
    if (server_socket != INVALID_SOCKET) {
        int v6only = 0;
        setsockopt(server_socket, SOL_SOCKET, SO_REUSEADDR, (const char *)&reuse, sizeof(reuse));
        setsockopt(server_socket, IPPROTO_IPV6, IPV6_V6ONLY, (const char *)&v6only, sizeof(v6only));

        struct sockaddr_in6 addr6;
        memset(&addr6, 0, sizeof(addr6));
        addr6.sin6_family = AF_INET6;
        addr6.sin6_addr = in6addr_any;
        addr6.sin6_port = htons(PORT);

        if (bind(server_socket, (struct sockaddr *)&addr6, sizeof(addr6)) != SOCKET_ERROR) {
            bound = 1;
        } else {
            closesocket(server_socket);
            server_socket = INVALID_SOCKET;
        }
    }

    /* Fallback to IPv4 if dual-stack IPv6 bind failed */
    if (!bound) {
        server_socket = socket(AF_INET, SOCK_STREAM, 0);

        if (server_socket == INVALID_SOCKET) {
            printf("Could not create server socket.\n");
            WSACleanup();
            return 1;
        }

        setsockopt(server_socket, SOL_SOCKET, SO_REUSEADDR, (const char *)&reuse, sizeof(reuse));

        struct sockaddr_in server_address;
        memset(&server_address, 0, sizeof(server_address));
        server_address.sin_family = AF_INET;
        server_address.sin_addr.s_addr = INADDR_ANY;
        server_address.sin_port = htons(PORT);

        if (bind(server_socket, (struct sockaddr *)&server_address, sizeof(server_address)) == SOCKET_ERROR) {
            printf("Port %d is unavailable.\n", PORT);
            closesocket(server_socket);
            WSACleanup();
            return 1;
        }
    }

    if (listen(server_socket, SOMAXCONN) == SOCKET_ERROR) {

        printf("Server could not start listening.\n");

        closesocket(server_socket);

        WSACleanup();

        return 1;
    }

    InitializeCriticalSection(&api_lock);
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

            HANDLE thread = CreateThread(
                NULL,
                0,
                client_thread,
                (LPVOID)(uintptr_t)client_socket,
                0,
                NULL
            );

            if (thread != NULL) {
                CloseHandle(thread);
            } else {
                handle_client(client_socket);
                closesocket(client_socket);
            }

        }
    }

    closesocket(server_socket);

    WSACleanup();

    return 0;
}
