/* Disposable Linux proof only. Abort rather than opening a network socket. */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <sys/socket.h>
#include <unistd.h>

int socket(int domain, int type, int protocol)
{
    if (domain == AF_INET || domain == AF_INET6) _exit(91);
    int (*original)(int, int, int) = dlsym(RTLD_NEXT, "socket");
    return original(domain, type, protocol);
}

int bind(int handle, const struct sockaddr *address, socklen_t length)
{
    _exit(92);
}

int listen(int handle, int backlog)
{
    _exit(93);
}
